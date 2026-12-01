import math
from datetime import datetime, timezone
from uuid import uuid4

from app.schemas.case_management import VALID_RECOVERY_STATUSES
from app.services.risk_service import assess_risk
from app.services.audit_service import append_audit


VALID_SORT_FIELDS = {
    "account_id", "borrower_id", "days_past_due", "outstanding_amount",
    "risk_score", "recovery_status", "assigned_agent_id", "city", "created_at",
}


def build_case_filter(
    search: str | None = None,
    dpd_min: int | None = None,
    dpd_max: int | None = None,
    risk_level: str | None = None,
    recovery_status: str | None = None,
    city: str | None = None,
    assigned_agent_id: str | None = None,
) -> dict:
    query: dict = {}
    if search:
        query["$or"] = [
            {"account_id": {"$regex": search, "$options": "i"}},
            {"borrower_id": {"$regex": search, "$options": "i"}},
        ]
    if dpd_min is not None or dpd_max is not None:
        query["days_past_due"] = {}
        if dpd_min is not None:
            query["days_past_due"]["$gte"] = dpd_min
        if dpd_max is not None:
            query["days_past_due"]["$lte"] = dpd_max
    if risk_level:
        query["risk_assessment.category"] = risk_level
    if recovery_status:
        query["recovery_status"] = recovery_status
    if city:
        query["city"] = city
    if assigned_agent_id:
        query["assigned_agent_id"] = assigned_agent_id
    return query


def priority_sort_key(case: dict) -> tuple:
    assessment = case.get("risk_assessment") or {}
    return (assessment.get("priority_score", assessment.get("score", 0)), int(case.get("days_past_due", 0) or 0))


async def list_cases(db, query: dict, page: int, page_size: int, sort_by: str, sort_direction: str) -> dict:
    collection = db.recovery_cases
    total = await collection.count_documents(query)
    direction = -1 if sort_direction.lower() == "desc" else 1
    cursor = collection.find(query)
    cursor = cursor.sort(sort_by, direction)
    skip = (page - 1) * page_size
    items = await cursor.skip(skip).limit(page_size).to_list(length=page_size)
    pages = math.ceil(total / page_size) if page_size else 0
    return {"items": items, "total": total, "page": page, "page_size": page_size, "pages": pages}


async def reassess_case(db, account_id: str, actor: dict | None = None) -> dict:
    collection = db.recovery_cases
    case = await collection.find_one({"account_id": account_id})
    if not case:
        return None

    assessment = assess_risk(case)
    now = datetime.now(timezone.utc)
    assessment["assessed_at"] = now

    await collection.update_one(
        {"account_id": account_id},
        {"$set": {"risk_assessment": assessment, "updated_at": now}},
    )

    await db.risk_assessments.insert_one({
        "assessment_id": str(uuid4()),
        "account_id": account_id,
        "assessment": assessment,
        "engine_version": assessment["engine_version"],
        "assessed_at": now,
    })
    await append_audit(db, actor=actor or {"user_id": "system", "role": "System"}, action="Risk Assessment Created", entity="recovery_cases", entity_id=account_id, change_summary={"score": assessment["score"], "category": assessment["category"], "engine_version": assessment["engine_version"]}, correlation_id=None)

    case["risk_assessment"] = assessment
    return assessment


async def append_lifecycle(db, account_id: str, event_type: str, previous_value: str | None, new_value: str | None, reason: str) -> dict:
    event = {
        "event_id": str(uuid4()),
        "account_id": account_id,
        "event_type": event_type,
        "previous_value": previous_value,
        "new_value": new_value,
        "reason": reason,
        "timestamp": datetime.now(timezone.utc),
    }
    await db.case_lifecycle.insert_one(event)
    return event


async def update_case_status(db, account_id: str, recovery_status: str, reason: str, actor: dict | None = None) -> dict:
    if recovery_status not in VALID_RECOVERY_STATUSES:
        raise ValueError("Invalid recovery status")

    collection = db.recovery_cases
    case = await collection.find_one({"account_id": account_id})
    if not case:
        return None

    previous = case.get("recovery_status")
    now = datetime.now(timezone.utc)
    await collection.update_one(
        {"account_id": account_id},
        {"$set": {"recovery_status": recovery_status, "updated_at": now}},
    )
    await append_lifecycle(db, account_id, "status_update", previous, recovery_status, reason)
    await append_audit(db, actor=actor or {"user_id": "system", "role": "System"}, action="Case Status Changed", entity="recovery_cases", entity_id=account_id, change_summary={"previous": previous, "new": recovery_status, "reason": reason}, correlation_id=None)

    reassessed = await reassess_case(db, account_id, actor)
    updated = await collection.find_one({"account_id": account_id})
    if reassessed:
        updated["risk_assessment"] = reassessed
    return updated


async def assign_case(db, account_id: str, assigned_agent_id: str, reason: str, actor: dict | None = None) -> dict:
    collection = db.recovery_cases
    case = await collection.find_one({"account_id": account_id})
    if not case:
        return None

    agent = await db.agents.find_one({"agent_id": assigned_agent_id})
    if not agent or agent.get("status") != "Active" or agent.get("availability", "Available") != "Available":
        raise ValueError("Agent is missing, inactive, or unavailable")

    previous = case.get("assigned_agent_id")
    now = datetime.now(timezone.utc)
    await collection.update_one(
        {"account_id": account_id},
        {"$set": {"assigned_agent_id": assigned_agent_id, "updated_at": now}},
    )

    await append_lifecycle(db, account_id, "assignment" if not previous else "reassignment", previous, assigned_agent_id, reason)
    await append_audit(db, actor=actor or {"user_id": "system", "role": "System"}, action="Agent Assigned" if not previous else "Agent Reassigned", entity="recovery_cases", entity_id=account_id, change_summary={"previous_agent": previous, "new_agent": assigned_agent_id, "reason": reason}, correlation_id=None)
    await db.case_assignments.insert_one({
        "assignment_id": str(uuid4()),
        "account_id": account_id,
        "previous_agent_id": previous,
        "assigned_agent_id": assigned_agent_id,
        "reason": reason,
        "assigned_at": now,
    })

    reassessed = await reassess_case(db, account_id, actor)
    updated = await collection.find_one({"account_id": account_id})
    if reassessed:
        updated["risk_assessment"] = reassessed
    return updated


async def ranked_cases(db, limit: int = 20) -> list:
    cursor = db.recovery_cases.find({"recovery_status": {"$ne": "Resolved"}})
    cases = await cursor.to_list(length=1000)
    cases.sort(key=priority_sort_key, reverse=True)
    return cases[:limit]

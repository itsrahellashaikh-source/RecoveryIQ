from datetime import datetime, timezone
from uuid import uuid4

from app.services.audit_service import append_audit


VALID_TASK_STATUSES = {"Scheduled", "In Progress", "Completed", "Cancelled", "Failed"}
VALID_VISIT_STATUSES = {"Scheduled", "Checked In", "Checked Out", "Completed", "Failed", "Cancelled"}


async def sync_visit_operation(db, operation_id: str, event_type: str, payload: dict) -> dict:
    existing = await db.sync_operations.find_one({"operation_id": operation_id})
    if existing:
        return {"status": "already_applied", "operation": existing}

    if event_type == "field_visit_checkin":
        task = await db.field_tasks.find_one({"task_id": payload.get("task_id")})
        case = await db.recovery_cases.find_one({"account_id": payload.get("account_id")})
        if not task or not case or task.get("account_id") != payload.get("account_id"):
            raise ValueError("Check-in must reference an existing matching task and recovery case")
        if payload.get("agent_id") and task.get("agent_id") != payload.get("agent_id"):
            raise ValueError("Task is not assigned to the supplied authenticated agent")
    elif event_type == "field_visit_checkout":
        visit = await db.field_visits.find_one({"visit_id": payload.get("visit_id")})
        if not visit or visit.get("status") != "Checked In":
            raise ValueError("Only an existing checked-in visit can be checked out")
        if payload.get("agent_id") and visit.get("agent_id") != payload.get("agent_id"):
            raise ValueError("Visit is not owned by the authenticated agent")
    else:
        raise ValueError("Unsupported field event")

    operation = {
        "operation_id": operation_id,
        "event_type": event_type,
        "payload": payload,
        "applied_at": datetime.now(timezone.utc),
    }
    await db.sync_operations.insert_one(operation)

    await append_audit(db, actor={"user_id": payload.get("actor_user_id", "system"), "role": payload.get("actor_role", "System")}, action="Field Offline Event Applied", entity="field_visits", entity_id=operation_id, change_summary={"event_type": event_type, "operation_id": operation_id}, correlation_id=operation_id)

    if event_type == "field_visit_checkin":
        visit_id = payload.get("visit_id") or str(uuid4())
        visit = {
            "visit_id": visit_id,
            "task_id": payload.get("task_id"),
            "account_id": payload.get("account_id"),
            "agent_id": payload.get("agent_id"),
            "status": "Checked In",
            "check_in": {"timestamp": datetime.now(timezone.utc), "latitude": payload.get("latitude"), "longitude": payload.get("longitude"), "notes": payload.get("notes")},
            "created_at": datetime.now(timezone.utc),
        }
        await db.field_visits.insert_one(visit)
    elif event_type == "field_visit_checkout":
        visit_id = payload.get("visit_id")
        if visit_id:
            await db.field_visits.update_one({"visit_id": visit_id}, {"$set": {
                "status": "Checked Out" if payload.get("outcome") not in {"Failed", "Completed"} else payload["outcome"],
                "check_out": {"timestamp": datetime.now(timezone.utc), "outcome": payload.get("outcome"), "notes": payload.get("notes"), "failed_reason": payload.get("failed_reason"), "follow_up_action": payload.get("follow_up_action")},
                "updated_at": datetime.now(timezone.utc),
            }})
    return {"status": "applied", "operation": operation}


async def create_field_task(db, payload: dict) -> dict:
    task = dict(payload)
    task["task_id"] = str(uuid4())
    task["status"] = "Scheduled"
    task["created_at"] = datetime.now(timezone.utc)
    task["updated_at"] = task["created_at"]
    await db.field_tasks.insert_one(task)
    return task


async def update_field_task_status(db, task_id: str, status_value: str) -> dict | None:
    if status_value not in VALID_TASK_STATUSES:
        raise ValueError("Invalid field task status")
    task = await db.field_tasks.find_one({"task_id": task_id})
    if not task:
        return None
    await db.field_tasks.update_one({"task_id": task_id}, {"$set": {"status": status_value, "updated_at": datetime.now(timezone.utc)}})
    task["status"] = status_value
    return task

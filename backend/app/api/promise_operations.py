from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query

from app.database import supabase_client
from app.schemas.operations import EscalationRequest, PromiseRequest
from app.services.promise_service import create_promise, detect_broken_promises, update_promise
from app.core.permissions import require_permission
from app.core.security import get_current_user
from app.core.access import authenticated_agent_id, ensure_case_access
from app.services.audit_service import append_audit


router = APIRouter(prefix="/operations", tags=["promises-escalations"])

_UNSET = object()
database: Any = _UNSET


def require_database():
    db = supabase_client.database if database is _UNSET else database
    if db is None:
        raise HTTPException(status_code=503, detail="Supabase is not configured")
    return db


@router.post("/promises", dependencies=[Depends(require_permission("promises:create"))])
async def create(payload: PromiseRequest, current_user: dict = Depends(get_current_user)):
    db = require_database()
    case = await ensure_case_access(db, current_user, payload.account_id, "promises:create")
    if case.get("borrower_id") != payload.borrower_id:
        raise HTTPException(status_code=404, detail="Recovery case not found")
    promise_data = payload.model_dump(mode="json")
    if current_user.get("role") == "Field Agent":
        promise_data["agent_id"] = authenticated_agent_id(current_user)
    promise = await create_promise(db, promise_data, actor=current_user)
    promise.pop("_id", None)
    return promise


@router.patch("/promises/{promise_id}/status", dependencies=[Depends(require_permission("promises:manage"))])
async def status_update(promise_id: str, status_value: str, current_user: dict = Depends(get_current_user)):
    db = require_database()
    try:
        existing = await db.promises_to_pay.find_one({"promise_id": promise_id})
        if not existing:
            raise HTTPException(status_code=404, detail="Promise not found")
        await ensure_case_access(db, current_user, existing["account_id"], "promises:manage")
        promise = await update_promise(db, promise_id, status_value, current_user)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    if not promise:
        raise HTTPException(status_code=404, detail="Promise not found")
    promise.pop("_id", None)
    return promise


@router.get("/promises", dependencies=[Depends(require_permission("promises:read"))])
async def list_promises(status_value: str | None = Query(default=None, alias="status"), account_id: str | None = None, overdue: bool = False, current_user: dict = Depends(get_current_user)):
    db = require_database()
    query = {}
    if current_user.get("role") == "Field Agent":
        agent_id = authenticated_agent_id(current_user)
        assigned = await db.recovery_cases.find({"assigned_agent_id": agent_id}, {"account_id": 1}).to_list(length=1000)
        query["account_id"] = {"$in": [item["account_id"] for item in assigned]}
    if status_value:
        query["status"] = status_value
    if account_id:
        if current_user.get("role") == "Field Agent" and account_id not in query["account_id"]["$in"]:
            raise HTTPException(status_code=404, detail="Promise not found")
        query["account_id"] = account_id
    promises = await db.promises_to_pay.find(query).sort("promised_date", 1).to_list(length=None)
    if overdue:
        now = datetime.now(timezone.utc)
        filtered = []
        for p in promises:
            if p.get("status") != "Pending":
                continue
            dt = datetime.fromisoformat(str(p["promised_date"]).replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            if dt < now:
                filtered.append(p)
        promises = filtered
    for promise in promises:
        promise.pop("_id", None)
    return promises


@router.post("/promises/detect-broken", dependencies=[Depends(require_permission("promises:manage"))])
async def broken_detection():
    db = require_database()
    broken = await detect_broken_promises(db, datetime.now(timezone.utc))
    return {"broken_promise_ids": broken}


@router.post("/escalations", dependencies=[Depends(require_permission("escalations:manage"))])
async def create_escalation(payload: EscalationRequest, current_user: dict = Depends(get_current_user)):
    db = require_database()
    await ensure_case_access(db, current_user, payload.account_id, "escalations:manage")
    document = payload.model_dump()
    document.update({"escalation_id": str(uuid4()), "status": "Open", "created_at": datetime.now(timezone.utc)})
    await db.escalations.insert_one(document)
    await append_audit(db, actor=current_user, action="Escalation Created", entity="escalations", entity_id=document["escalation_id"], change_summary={"account_id": payload.account_id, "reason": payload.reason, "level": payload.level}, correlation_id=None)
    document.pop("_id", None)
    return document


@router.get("/escalations", dependencies=[Depends(require_permission("escalations:manage"))])
async def list_escalations(account_id: str | None = None, status_value: str | None = Query(default=None, alias="status")):
    db = require_database()
    query = {}
    if account_id:
        query["account_id"] = account_id
    if status_value:
        query["status"] = status_value
    items = await db.escalations.find(query).sort("created_at", -1).to_list(length=None)
    for item in items:
        item.pop("_id", None)
    return items

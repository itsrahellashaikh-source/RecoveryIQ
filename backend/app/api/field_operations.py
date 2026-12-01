from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from app.database import supabase_client
from app.schemas.operations import FieldTaskRequest, OfflineVisitSync, FieldVisitCheckIn, FieldVisitCheckOut
from app.services.field_service import create_field_task, sync_visit_operation, update_field_task_status
from app.core.permissions import require_permission
from app.core.security import get_current_user
from app.core.access import authenticated_agent_id, ensure_case_access, ensure_task_access, ensure_visit_access, require_role_permission


router = APIRouter(prefix="/operations/field", tags=["field-operations"])

_UNSET = object()
database: Any = _UNSET


def require_database():
    db = supabase_client.database if database is _UNSET else database
    if db is None:
        raise HTTPException(status_code=503, detail="Supabase is not configured")
    return db


@router.post("/tasks", dependencies=[Depends(require_permission("field_tasks:manage"))])
async def create_task(payload: FieldTaskRequest):
    db = require_database()
    case = await db.recovery_cases.find_one({"account_id": payload.account_id})
    agent = await db.agents.find_one({"agent_id": payload.agent_id})
    if not case or not agent or agent.get("status") != "Active":
        raise HTTPException(status_code=404, detail="Recovery case or active agent not found")
    task = await create_field_task(db, payload.model_dump())
    task.pop("_id", None)
    return task


@router.patch("/tasks/{task_id}/status")
async def task_status(task_id: str, status_value: str, current_user: dict = Depends(get_current_user)):
    db = require_database()
    permission = "field_tasks:read" if current_user.get("role") == "Field Agent" else "field_tasks:manage"
    await ensure_task_access(db, current_user, task_id, permission)
    if current_user.get("role") == "Field Agent" and status_value not in {"In Progress", "Completed", "Failed"}:
        raise HTTPException(status_code=403, detail="Field agents cannot set this task state")
    try:
        task = await update_field_task_status(db, task_id, status_value)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    if not task:
        raise HTTPException(status_code=404, detail="Field task not found")
    task.pop("_id", None)
    return task


@router.get("/tasks")
async def list_tasks(agent_id: str | None = None, status_value: str | None = Query(default=None, alias="status"), page: int = Query(default=1, ge=1), page_size: int = Query(default=20, ge=1, le=100), current_user: dict = Depends(get_current_user)):
    db = require_database()
    query = {}
    if current_user.get("role") == "Field Agent":
        query["agent_id"] = authenticated_agent_id(current_user)
    else:
        require_role_permission(current_user, "field_tasks:manage")
    if agent_id and current_user.get("role") != "Field Agent":
        query["agent_id"] = agent_id
    if status_value:
        query["status"] = status_value
    total = await db.field_tasks.count_documents(query)
    items = await db.field_tasks.find(query).sort("scheduled_at", 1).skip((page - 1) * page_size).limit(page_size).to_list(length=page_size)
    for item in items:
        item.pop("_id", None)
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.post("/sync", dependencies=[Depends(require_permission("field_visits:write"))])
async def sync_visit(payload: OfflineVisitSync, current_user: dict = Depends(get_current_user)):
    db = require_database()
    if payload.event_type not in {"field_visit_checkin", "field_visit_checkout"}:
        raise HTTPException(status_code=422, detail="Unsupported offline field event")
    event_payload = dict(payload.payload)
    event_payload["actor_user_id"] = current_user.get("user_id")
    event_payload["actor_role"] = current_user.get("role")
    if current_user.get("role") == "Field Agent":
        agent_id = authenticated_agent_id(current_user)
        event_payload["agent_id"] = agent_id
        if payload.event_type == "field_visit_checkin":
            await ensure_case_access(db, current_user, event_payload.get("account_id", ""))
            await ensure_task_access(db, current_user, event_payload.get("task_id", ""))
        else:
            await ensure_visit_access(db, current_user, event_payload.get("visit_id", ""), "field_visits:write")
    operation_id = f"{current_user.get('user_id')}:{payload.operation_id}"
    return await sync_visit_operation(db, operation_id, payload.event_type, event_payload)


@router.post("/visits/checkin", dependencies=[Depends(require_permission("field_visits:write"))])
async def checkin_visit(payload: FieldVisitCheckIn, current_user: dict = Depends(get_current_user)):
    db = require_database()
    event_payload = payload.model_dump()
    event_payload["actor_user_id"] = current_user.get("user_id")
    event_payload["actor_role"] = current_user.get("role")
    if current_user.get("role") == "Field Agent":
        event_payload["agent_id"] = authenticated_agent_id(current_user)
        await ensure_case_access(db, current_user, payload.account_id)
        task = await ensure_task_access(db, current_user, payload.task_id)
        if task.get("account_id") != payload.account_id:
            raise HTTPException(status_code=404, detail="Field task not found")
    else:
        require_role_permission(current_user, "field_visits:write")
    operation_id = f"{current_user.get('user_id')}:{payload.task_id}:{payload.account_id}"
    return await sync_visit_operation(db, operation_id, "field_visit_checkin", event_payload)


async def _checkout_visit_impl(visit_id: str, payload: FieldVisitCheckOut, current_user: dict):
    db = require_database()
    visit = await ensure_visit_access(db, current_user, visit_id, "field_visits:write")
    operation_id = f"{current_user.get('user_id')}:checkout-{visit_id}"
    checkout_payload = payload.model_dump()
    checkout_payload["actor_user_id"] = current_user.get("user_id")
    checkout_payload["actor_role"] = current_user.get("role")
    checkout_payload["visit_id"] = visit_id
    checkout_payload["agent_id"] = current_user.get("agent_id")
    if current_user.get("role") == "Field Agent":
        await ensure_case_access(db, current_user, visit.get("account_id", ""))
    return await sync_visit_operation(db, operation_id, "field_visit_checkout", checkout_payload)


@router.post("/visits/{visit_id}/checkout", dependencies=[Depends(require_permission("field_visits:write"))])
async def checkout_visit(visit_id: str, payload: FieldVisitCheckOut, current_user: dict = Depends(get_current_user)):
    return await _checkout_visit_impl(visit_id, payload, current_user)


@router.patch("/visits/{visit_id}/checkout", dependencies=[Depends(require_permission("field_visits:write"))])
async def checkout_visit_patch(visit_id: str, payload: FieldVisitCheckOut, current_user: dict = Depends(get_current_user)):
    return await _checkout_visit_impl(visit_id, payload, current_user)


@router.get("/visits")
async def list_visits(account_id: str | None = None, status_value: str | None = Query(default=None, alias="status"), page: int = Query(default=1, ge=1), page_size: int = Query(default=20, ge=1, le=100), current_user: dict = Depends(get_current_user)):
    db = require_database()
    query = {}
    if current_user.get("role") == "Field Agent":
        query["agent_id"] = authenticated_agent_id(current_user)
        if account_id:
            await ensure_case_access(db, current_user, account_id)
            query["account_id"] = account_id
    else:
        require_role_permission(current_user, "field_tasks:manage")
    if account_id and current_user.get("role") != "Field Agent":
        query["account_id"] = account_id
    if status_value:
        query["status"] = status_value
    total = await db.field_visits.count_documents(query)
    items = await db.field_visits.find(query).sort("created_at", -1).skip((page - 1) * page_size).limit(page_size).to_list(length=page_size)
    for item in items:
        item.pop("_id", None)
    return {"items": items, "total": total, "page": page, "page_size": page_size}

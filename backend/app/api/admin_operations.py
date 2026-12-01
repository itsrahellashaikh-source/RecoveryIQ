from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.database import supabase_client
from app.services.audit_service import append_audit
from app.core.permissions import require_permission
from app.core.security import get_current_user


router = APIRouter(prefix="/operations/admin", tags=["admin-compliance"])

_UNSET = object()
database: Any = _UNSET


class RoleUpdateRequest(BaseModel):
    role: str


class InstitutionApprovalRequest(BaseModel):
    reason: str


class SettingUpdateRequest(BaseModel):
    key: str
    value: object


def require_database():
    db = supabase_client.database if database is _UNSET else database
    if db is None:
        raise HTTPException(status_code=503, detail="Supabase is not configured")
    return db


@router.get("/users/pending-institutions", dependencies=[Depends(require_permission("users:manage"))])
async def list_pending_institutions():
    db = require_database()
    cursor = db.users.find(
        {
            "account_status": "pending",
            "is_active": True,
            "institution.name": {"$exists": True},
        },
        {
            "_id": 0,
            "user_id": 1,
            "name": 1,
            "email": 1,
            "role": 1,
            "institution": 1,
            "created_at": 1,
        },
    ).sort("created_at", -1)
    items = await cursor.to_list(length=200)
    return {"items": items, "total": len(items)}


@router.post(
    "/users/{user_id}/approve-institution",
    dependencies=[Depends(require_permission("users:manage"))],
)
async def approve_institution(
    user_id: str,
    payload: InstitutionApprovalRequest,
    current_user: dict = Depends(get_current_user),
):
    reason = payload.reason.strip()
    if len(reason) < 8:
        raise HTTPException(status_code=422, detail="Provide an approval reason of at least 8 characters.")

    db = require_database()
    pending_filter = {
        "user_id": user_id,
        "account_status": "pending",
        "is_active": True,
        "institution.name": {"$exists": True},
    }
    user = await db.users.find_one(pending_filter)
    if not user:
        existing = await db.users.find_one({"user_id": user_id}, {"_id": 0, "user_id": 1})
        if not existing:
            raise HTTPException(status_code=404, detail="Institution account not found.")
        raise HTTPException(status_code=409, detail="Only active pending institution registrations can be approved.")

    now = datetime.now(timezone.utc)
    result = await db.users.update_one(
        pending_filter,
        {"$set": {"account_status": "active", "updated_at": now}},
    )
    if result.matched_count != 1:
        raise HTTPException(status_code=409, detail="Institution account status changed; refresh the pending queue.")

    await append_audit(
        db,
        actor=current_user,
        action="Institution Approved",
        entity="users",
        entity_id=user_id,
        change_summary={
            "previous_status": "pending",
            "new_status": "active",
            "reason": reason,
        },
        correlation_id=None,
    )
    return {
        "user_id": user_id,
        "account_status": "active",
        "role": user.get("role"),
        "message": "Institution account approved. Its existing role and permissions were not changed.",
    }


@router.get("/settings", dependencies=[Depends(require_permission("settings:manage"))])
async def list_settings():
    db = require_database()
    items = await db.system_settings.find({}).sort("key", 1).to_list(length=None)
    for item in items:
        item.pop("_id", None)
    return {"items": items}


@router.patch("/users/{user_id}/role", dependencies=[Depends(require_permission("users:manage"))])
async def change_role(user_id: str, payload: RoleUpdateRequest, current_user: dict = Depends(get_current_user)):
    db = require_database()
    if user_id == current_user.get("user_id"):
        raise HTTPException(status_code=403, detail="Users cannot change their own role")
    allowed = {"Field Agent", "Level-2 Manager", "Level-1 Manager", "Executive"}
    if payload.role not in allowed:
        raise HTTPException(status_code=422, detail="Invalid role")
    user = await db.users.find_one({"user_id": user_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    previous = user.get("role")
    await db.users.update_one({"user_id": user_id}, {"$set": {"role": payload.role, "updated_at": datetime.now(timezone.utc)}})
    await append_audit(db, actor=current_user, action="Role Changed", entity="users", entity_id=user_id, change_summary={"previous_role": previous, "new_role": payload.role}, correlation_id=None)
    user["role"] = payload.role
    user.pop("_id", None)
    return user


@router.patch("/settings", dependencies=[Depends(require_permission("settings:manage"))])
async def change_setting(payload: SettingUpdateRequest, current_user: dict = Depends(get_current_user)):
    db = require_database()
    previous = await db.system_settings.find_one({"key": payload.key})
    await db.system_settings.update_one({"key": payload.key}, {"$set": {"key": payload.key, "value": payload.value, "updated_at": datetime.now(timezone.utc)}}, upsert=True)
    await append_audit(db, actor=current_user, action="Setting Changed", entity="system_settings", entity_id=payload.key, change_summary={"previous": previous.get("value") if previous else None, "new": payload.value}, correlation_id=None)
    return {"key": payload.key, "value": payload.value}

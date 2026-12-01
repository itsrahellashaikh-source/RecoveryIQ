from datetime import datetime, time, timezone
import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from app.database import supabase_client
from app.core.permissions import require_permission


router = APIRouter(prefix="/operations/audit", tags=["audit"])

_UNSET = object()
database: Any = _UNSET


def require_database():
    db = supabase_client.database if database is _UNSET else database
    if db is None:
        raise HTTPException(status_code=503, detail="Supabase is not configured")
    return db


def build_audit_filter_query(
    entity_id: str | None = None,
    action: str | None = None,
    actor_role: str | None = None,
    entity: str | None = None,
    search: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
) -> dict:
    query = {}
    if entity_id:
        query["entity_id"] = {"$regex": re.escape(entity_id.strip()), "$options": "i"}
    if action:
        query["action"] = {"$regex": re.escape(action.strip()), "$options": "i"}
    if actor_role:
        query["actor_role"] = actor_role
    if entity:
        query["entity"] = {"$regex": re.escape(entity.strip()), "$options": "i"}
    if search and search.strip():
        expression = re.escape(search.strip())
        query["$or"] = [
            {field: {"$regex": expression, "$options": "i"}}
            for field in ("actor_id", "actor_role", "action", "entity", "entity_id", "correlation_id")
        ]
    timestamp = {}
    for key, value in (("$gte", date_from), ("$lte", date_to)):
        if not value:
            continue
        try:
            if len(value) == 10:
                date = datetime.fromisoformat(value).date()
                parsed = datetime.combine(date, time.min if key == "$gte" else time.max, tzinfo=timezone.utc)
            else:
                parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
                if parsed.tzinfo is None:
                    parsed = parsed.replace(tzinfo=timezone.utc)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=f"Invalid audit date filter: {value}") from exc
        timestamp[key] = parsed
    if timestamp:
        query["timestamp"] = timestamp
    return query


@router.get("/logs", dependencies=[Depends(require_permission("audit:read"))])
async def audit_logs(
    entity_id: str | None = None,
    action: str | None = None,
    actor_role: str | None = None,
    entity: str | None = None,
    search: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    db = require_database()
    query = build_audit_filter_query(entity_id, action, actor_role, entity, search, date_from, date_to)
    total = await db.audit_logs.count_documents(query)
    items = await db.audit_logs.find(query).sort("timestamp", -1).skip((page - 1) * page_size).limit(page_size).to_list(length=page_size)
    for item in items:
        item.pop("_id", None)
    return {"items": items, "total": total, "page": page, "page_size": page_size}

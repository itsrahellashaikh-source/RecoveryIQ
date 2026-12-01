from datetime import datetime, time, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from app.database import supabase_client
from app.schemas.operations import BorrowerFollowUpRequest, BorrowerFollowUpUpdate, BorrowerNoteRequest, BorrowerNoteUpdate, BorrowerProfileRequest
from app.services.borrower_service import (
    create_borrower_follow_up,
    create_borrower_note,
    delete_borrower_note,
    set_borrower_note_status,
    update_borrower_follow_up,
    update_borrower_note,
    upsert_borrower,
)
from app.core.permissions import require_permission
from app.core.security import get_current_user
from app.core.access import ensure_borrower_access


router = APIRouter(prefix="/operations", tags=["borrower-management"])

_UNSET = object()
database: Any = _UNSET


def require_database():
    db = supabase_client.database if database is _UNSET else database
    if db is None:
        raise HTTPException(status_code=503, detail="Supabase is not configured")
    return db


def _normalize_date_bound(value: str, is_end: bool) -> str:
    if len(value) == 10:
        parsed = datetime.fromisoformat(value).date()
        dt = datetime.combine(parsed, time.max if is_end else time.min, tzinfo=timezone.utc)
        return dt.isoformat()
    return value


@router.post("/borrowers", dependencies=[Depends(require_permission("borrowers:manage"))])
async def create_borrower(payload: BorrowerProfileRequest):
    db = require_database()
    borrower = await upsert_borrower(db, payload.model_dump())
    borrower.pop("_id", None)
    return borrower


@router.get("/borrowers/{borrower_id}")
async def get_borrower(borrower_id: str, current_user: dict = Depends(get_current_user)):
    db = require_database()
    await ensure_borrower_access(db, current_user, borrower_id)
    borrower = await db.borrowers.find_one({"borrower_id": borrower_id})
    if not borrower:
        raise HTTPException(status_code=404, detail="Borrower not found")
    borrower.pop("_id", None)
    return borrower


@router.post("/borrower-notes", dependencies=[Depends(require_permission("borrower_notes:write"))])
async def create_note(payload: BorrowerNoteRequest, current_user: dict = Depends(get_current_user)):
    db = require_database()
    await ensure_borrower_access(db, current_user, payload.borrower_id, "borrower_notes:write")
    case = await db.recovery_cases.find_one({"account_id": payload.account_id, "borrower_id": payload.borrower_id})
    if not case:
        raise HTTPException(status_code=404, detail="Recovery case and borrower relationship not found")
    if current_user.get("role") == "Field Agent":
        case = await db.recovery_cases.find_one({"account_id": payload.account_id, "borrower_id": payload.borrower_id, "assigned_agent_id": current_user.get("agent_id")})
        if not case:
            raise HTTPException(status_code=404, detail="Recovery case not found")
    note = await create_borrower_note(db, payload.model_dump(), actor=current_user)
    note.pop("_id", None)
    return note


@router.get("/borrower-notes")
async def list_notes(
    account_id: str | None = None,
    borrower_id: str | None = None,
    language: str | None = None,
    reason: str | None = None,
    priority: str | None = None,
    status: str | None = None,
    agent_id: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    search: str | None = None,
    sort: str = "created_at_desc",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: dict = Depends(get_current_user),
):
    db = require_database()
    if current_user.get("role") == "Field Agent":
        agent_id = current_user.get("agent_id")
        if account_id:
            case = await db.recovery_cases.find_one({"account_id": account_id, "assigned_agent_id": agent_id})
            if not case:
                raise HTTPException(status_code=404, detail="Borrower notes not found")
        else:
            assigned_cases = await db.recovery_cases.find({"assigned_agent_id": agent_id}, {"account_id": 1}).to_list(length=1000)
            account_ids = [case["account_id"] for case in assigned_cases]
            query = {"account_id": {"$in": account_ids}}
            if borrower_id:
                query["borrower_id"] = borrower_id
            total = await db.borrower_notes.count_documents(query)
            items = await db.borrower_notes.find(query).sort("created_at", -1).skip((page - 1) * page_size).limit(page_size).to_list(length=page_size)
            for item in items:
                item.pop("_id", None)
            return {"items": items, "total": total, "page": page, "page_size": page_size}
    else:
        await ensure_borrower_access(db, current_user, borrower_id, "borrower_notes:read") if borrower_id else None
    query = {}
    if account_id:
        query["account_id"] = account_id
    if borrower_id:
        query["borrower_id"] = borrower_id
    if language:
        query["language"] = language
    if reason:
        query["non_payment_reason"] = {"$regex": reason, "$options": "i"}
    if priority:
        query["priority"] = priority
    if status:
        query["status"] = status
    if agent_id:
        query["agent_id"] = agent_id
    if date_from or date_to:
        bounds = {}
        if date_from:
            bounds["$gte"] = _normalize_date_bound(date_from, is_end=False)
        if date_to:
            bounds["$lte"] = _normalize_date_bound(date_to, is_end=True)
        query["created_at"] = bounds
    if search:
        query["$or"] = [
            {"original_statement": {"$regex": search, "$options": "i"}},
            {"translated_statement": {"$regex": search, "$options": "i"}},
            {"remarks": {"$regex": search, "$options": "i"}},
            {"account_id": {"$regex": search, "$options": "i"}},
            {"borrower_id": {"$regex": search, "$options": "i"}},
        ]
    total = await db.borrower_notes.count_documents(query)
    sort_field = "created_at"
    sort_direction = -1
    if sort == "created_at_asc":
        sort_direction = 1
    elif sort == "priority":
        sort_field = "priority"
        sort_direction = -1
    elif sort == "updated_at":
        sort_field = "updated_at"
        sort_direction = -1
    items = await db.borrower_notes.find(query).sort(sort_field, sort_direction).skip((page - 1) * page_size).limit(page_size).to_list(length=page_size)
    for item in items:
        item.pop("_id", None)
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.patch("/borrower-notes/{note_id}", dependencies=[Depends(require_permission("borrower_notes:write"))])
async def update_note(note_id: str, payload: BorrowerNoteUpdate, current_user: dict = Depends(get_current_user)):
    db = require_database()
    note = await db.borrower_notes.find_one({"note_id": note_id})
    if not note:
        raise HTTPException(status_code=404, detail="Borrower note not found")
    await ensure_borrower_access(db, current_user, note["borrower_id"], "borrower_notes:write")
    try:
        updated = await update_borrower_note(db, note_id, payload.model_dump(exclude_unset=True), actor=current_user)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    updated.pop("_id", None)
    return updated


@router.post("/borrower-notes/{note_id}/archive", dependencies=[Depends(require_permission("borrower_notes:write"))])
async def archive_note(note_id: str, current_user: dict = Depends(get_current_user)):
    db = require_database()
    note = await db.borrower_notes.find_one({"note_id": note_id})
    if not note:
        raise HTTPException(status_code=404, detail="Borrower note not found")
    await ensure_borrower_access(db, current_user, note["borrower_id"], "borrower_notes:write")
    updated = await set_borrower_note_status(db, note_id, "Archived", actor=current_user)
    updated.pop("_id", None)
    return updated


@router.post("/borrower-notes/{note_id}/restore", dependencies=[Depends(require_permission("borrower_notes:write"))])
async def restore_note(note_id: str, current_user: dict = Depends(get_current_user)):
    db = require_database()
    note = await db.borrower_notes.find_one({"note_id": note_id})
    if not note:
        raise HTTPException(status_code=404, detail="Borrower note not found")
    await ensure_borrower_access(db, current_user, note["borrower_id"], "borrower_notes:write")
    updated = await set_borrower_note_status(db, note_id, "Open", actor=current_user)
    updated.pop("_id", None)
    return updated


@router.delete("/borrower-notes/{note_id}", dependencies=[Depends(require_permission("borrower_notes:write"))])
async def permanently_delete_note(note_id: str, current_user: dict = Depends(get_current_user)):
    db = require_database()
    note = await db.borrower_notes.find_one({"note_id": note_id})
    if not note:
        raise HTTPException(status_code=404, detail="Borrower note not found")
    await ensure_borrower_access(db, current_user, note["borrower_id"], "borrower_notes:write")
    try:
        deleted = await delete_borrower_note(db, note_id, actor=current_user)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    if not deleted:
        raise HTTPException(status_code=404, detail="Borrower note not found")
    return {"deleted": True}


@router.post("/borrower-follow-ups", dependencies=[Depends(require_permission("borrower_notes:write"))])
async def create_follow_up(payload: BorrowerFollowUpRequest, current_user: dict = Depends(get_current_user)):
    db = require_database()
    await ensure_borrower_access(db, current_user, payload.borrower_id, "borrower_notes:write")
    try:
        follow_up = await create_borrower_follow_up(db, payload.model_dump(mode="json"), actor=current_user)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    follow_up.pop("_id", None)
    return follow_up


@router.get("/borrower-follow-ups")
async def list_follow_ups(account_id: str | None = None, borrower_id: str | None = None, status_value: str | None = Query(default=None, alias="status"), current_user: dict = Depends(get_current_user)):
    db = require_database()
    query = {}
    if account_id:
        query["account_id"] = account_id
    if borrower_id:
        await ensure_borrower_access(db, current_user, borrower_id, "borrower_notes:read")
        query["borrower_id"] = borrower_id
    if status_value:
        query["status"] = status_value
    items = await db.borrower_follow_ups.find(query).sort("follow_up_date", 1).to_list(length=None)
    for item in items:
        item.pop("_id", None)
    return {"items": items, "total": len(items)}


@router.patch("/borrower-follow-ups/{follow_up_id}", dependencies=[Depends(require_permission("borrower_notes:write"))])
async def update_follow_up(follow_up_id: str, payload: BorrowerFollowUpUpdate, current_user: dict = Depends(get_current_user)):
    db = require_database()
    follow_up = await db.borrower_follow_ups.find_one({"follow_up_id": follow_up_id})
    if not follow_up:
        raise HTTPException(status_code=404, detail="Follow-up not found")
    await ensure_borrower_access(db, current_user, follow_up["borrower_id"], "borrower_notes:write")
    try:
        updated = await update_borrower_follow_up(db, follow_up_id, payload.status, actor=current_user)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    updated.pop("_id", None)
    return updated


@router.get("/borrowers/{borrower_id}/timeline")
async def borrower_timeline(borrower_id: str, account_id: str | None = None, current_user: dict = Depends(get_current_user)):
    db = require_database()
    await ensure_borrower_access(db, current_user, borrower_id, "borrower_notes:read")
    query = {"borrower_id": borrower_id}
    if account_id:
        query["account_id"] = account_id
    timeline = []

    notes = await db.borrower_notes.find(query).to_list(length=None)
    for item in notes:
        timeline.append({"event_id": item.get("note_id"), "timestamp": item.get("created_at"), "agent": item.get("agent_id") or "N/A", "type": "Note Created", "description": item.get("original_statement")[:160] if item.get("original_statement") else "Borrower note"})

    follow_ups = await db.borrower_follow_ups.find(query).to_list(length=None)
    for item in follow_ups:
        timeline.append({"event_id": item.get("follow_up_id"), "timestamp": item.get("created_at"), "agent": item.get("assigned_agent_id") or "N/A", "type": "Follow-up", "description": f"{item.get('follow_up_type')}: {item.get('status')}"})

    promises = await db.promises_to_pay.find(query).to_list(length=None)
    for item in promises:
        timeline.append({"event_id": item.get("promise_id"), "timestamp": item.get("created_at"), "agent": item.get("agent_id") or "N/A", "type": "Promise-to-Pay", "description": f"{item.get('status')}: INR {item.get('promised_amount')} promised"})

    payments = await db.payment_transactions.find(query).to_list(length=None)
    for item in payments:
        timeline.append({"event_id": item.get("transaction_id") or item.get("transaction_reference"), "timestamp": item.get("created_at"), "agent": item.get("agent_id") or "N/A", "type": "Payment Update", "description": f"{item.get('status')}: verified={bool(item.get('verified'))}"})

    visits = await db.field_visits.find(query).to_list(length=None)
    for item in visits:
        timeline.append({"event_id": item.get("visit_id"), "timestamp": item.get("created_at") or (item.get("check_in") or {}).get("timestamp"), "agent": item.get("agent_id") or "N/A", "type": "Field Visit", "description": item.get("outcome") or "Field visit event"})

    timeline.sort(key=lambda event: str(event.get("timestamp") or ""), reverse=True)
    return {"borrower_id": borrower_id, "account_id": account_id, "events": timeline, "source": "Persisted note, follow-up, promise, payment and field-visit records"}

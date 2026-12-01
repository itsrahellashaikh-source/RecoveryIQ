from datetime import datetime, timezone
from uuid import uuid4

from app.services.audit_service import append_audit


async def upsert_borrower(db, payload: dict) -> dict:
    now = datetime.now(timezone.utc)
    document = dict(payload)
    document["updated_at"] = now
    await db.borrowers.update_one({"borrower_id": document["borrower_id"]}, {"$set": document, "$setOnInsert": {"created_at": now}}, upsert=True)
    return await db.borrowers.find_one({"borrower_id": document["borrower_id"]})


async def create_borrower_note(db, payload: dict, actor: dict | None = None) -> dict:
    note = dict(payload)
    note["category"] = payload.get("category") or payload.get("non_payment_reason") or "Other"
    note["non_payment_reason"] = payload.get("non_payment_reason") or payload.get("category") or "Other"
    note["priority"] = payload.get("priority", "Medium")
    note["status"] = payload.get("status", "Open")
    note["agent_id"] = actor.get("agent_id") or actor.get("user_id") if actor else "system"
    note["agent_name"] = actor.get("name") if actor else "System"
    note["note_id"] = str(uuid4())
    note["created_at"] = datetime.now(timezone.utc)
    note["updated_at"] = note["created_at"]
    note["history"] = [{
        "revision": 1,
        "action": "Created",
        "timestamp": note["created_at"],
        "actor_id": actor.get("user_id") if actor else "system",
    }]
    await db.borrower_notes.insert_one(note)
    await append_audit(db, actor=actor or {"user_id": "system", "role": "System"}, action="Borrower Note Created", entity="borrower_notes", entity_id=note["note_id"], change_summary={"account_id": payload["account_id"], "category": payload["category"], "language": payload["language"]}, correlation_id=None)
    return note


async def update_borrower_note(db, note_id: str, updates: dict, actor: dict | None = None) -> dict | None:
    note = await db.borrower_notes.find_one({"note_id": note_id})
    if not note:
        return None
    if note.get("status") == "Archived" and updates.get("status") != "Open":
        raise ValueError("Restore the note before applying other updates.")
    clean = {key: value for key, value in updates.items() if value is not None}
    if not clean:
        raise ValueError("Provide at least one note field to update.")
    now = datetime.now(timezone.utc)
    clean["updated_at"] = now
    await db.borrower_notes.update_one({"note_id": note_id}, {"$set": clean})
    history = note.get("history", [])
    history.append({
        "revision": len(history) + 1,
        "action": "Updated",
        "timestamp": now,
        "actor_id": actor.get("user_id") if actor else "system",
        "fields": sorted(clean),
    })
    await db.borrower_notes.update_one({"note_id": note_id}, {"$set": {"history": history}})
    await append_audit(db, actor=actor or {"user_id": "system", "role": "System"}, action="Borrower Note Updated", entity="borrower_notes", entity_id=note_id, change_summary={"fields": sorted(clean)}, correlation_id=None)
    note.update(clean)
    note["history"] = history
    return note


async def set_borrower_note_status(db, note_id: str, status: str, actor: dict | None = None) -> dict | None:
    if status not in {"Archived", "Open"}:
        raise ValueError("A note can only be archived or restored.")
    note = await db.borrower_notes.find_one({"note_id": note_id})
    if not note:
        return None
    now = datetime.now(timezone.utc)
    action = "Borrower Note Archived" if status == "Archived" else "Borrower Note Restored"
    await db.borrower_notes.update_one({"note_id": note_id}, {"$set": {"status": status, "updated_at": now}})
    history = note.get("history", [])
    history.append({"revision": len(history) + 1, "action": "Archived" if status == "Archived" else "Restored", "timestamp": now, "actor_id": actor.get("user_id") if actor else "system"})
    await db.borrower_notes.update_one({"note_id": note_id}, {"$set": {"history": history}})
    await append_audit(db, actor=actor or {"user_id": "system", "role": "System"}, action=action, entity="borrower_notes", entity_id=note_id, change_summary={"status": status}, correlation_id=None)
    note.update({"status": status, "updated_at": now, "history": history})
    return note


async def delete_borrower_note(db, note_id: str, actor: dict | None = None) -> bool:
    note = await db.borrower_notes.find_one({"note_id": note_id})
    if not note:
        return False
    if note.get("status") != "Archived":
        raise ValueError("Archive the note before permanent deletion.")
    await db.borrower_notes.delete_one({"note_id": note_id})
    await append_audit(db, actor=actor or {"user_id": "system", "role": "System"}, action="Borrower Note Deleted", entity="borrower_notes", entity_id=note_id, change_summary={"retention_rule": "archived-note-permanent-delete"}, correlation_id=None)
    return True


async def create_borrower_follow_up(db, payload: dict, actor: dict | None = None) -> dict:
    case = await db.recovery_cases.find_one({"account_id": payload["account_id"], "borrower_id": payload["borrower_id"]})
    if not case:
        raise ValueError("Recovery case not found")
    document = dict(payload)
    document["follow_up_id"] = str(uuid4())
    document["status"] = "Pending"
    document["created_at"] = datetime.now(timezone.utc)
    document["updated_at"] = document["created_at"]
    await db.borrower_follow_ups.insert_one(document)
    await append_audit(db, actor=actor or {"user_id": "system", "role": "System"}, action="Follow-up Created", entity="borrower_follow_ups", entity_id=document["follow_up_id"], change_summary={"account_id": payload["account_id"], "follow_up_date": str(payload["follow_up_date"])}, correlation_id=None)
    return document


async def update_borrower_follow_up(db, follow_up_id: str, status: str, actor: dict | None = None) -> dict | None:
    if status not in {"Pending", "Completed", "Overdue", "Cancelled"}:
        raise ValueError("Invalid follow-up status")
    follow_up = await db.borrower_follow_ups.find_one({"follow_up_id": follow_up_id})
    if not follow_up:
        return None
    now = datetime.now(timezone.utc)
    await db.borrower_follow_ups.update_one({"follow_up_id": follow_up_id}, {"$set": {"status": status, "updated_at": now}})
    await append_audit(db, actor=actor or {"user_id": "system", "role": "System"}, action="Follow-up Completed" if status == "Completed" else "Follow-up Status Changed", entity="borrower_follow_ups", entity_id=follow_up_id, change_summary={"previous_status": follow_up.get("status"), "new_status": status}, correlation_id=None)
    follow_up.update({"status": status, "updated_at": now})
    return follow_up

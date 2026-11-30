from datetime import datetime, timezone
from uuid import uuid4


async def append_audit(db, *, actor: dict, action: str, entity: str, entity_id: str, change_summary: dict, correlation_id: str | None = None) -> dict:
    record = {
        "audit_id": str(uuid4()),
        "actor_id": actor.get("user_id") or actor.get("id"),
        "actor_role": actor.get("role", "Unknown"),
        "action": action,
        "entity": entity,
        "entity_id": entity_id,
        "timestamp": datetime.now(timezone.utc),
        "correlation_id": correlation_id,
        "change_summary": change_summary,
    }
    await db.audit_logs.insert_one(record)
    return record


def prevent_audit_mutation(operation: str) -> None:
    raise PermissionError(f"Audit records are append-only; {operation} is prohibited")

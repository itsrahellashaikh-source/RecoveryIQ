from datetime import datetime, timezone
from uuid import uuid4

from app.services.audit_service import append_audit


VALID_PROMISE_STATUSES = {"Pending", "Fulfilled", "Broken", "Overdue", "Cancelled"}


async def create_promise(db, payload: dict, actor: dict | None = None) -> dict:
    promise = dict(payload)
    promise["promise_id"] = str(uuid4())
    promise["status"] = "Pending"
    promise["created_at"] = datetime.now(timezone.utc)
    promise["updated_at"] = promise["created_at"]
    await db.promises_to_pay.insert_one(promise)

    await db.recovery_cases.update_one(
        {"account_id": promise["account_id"]},
        {"$set": {"recovery_status": "Promise to Pay", "updated_at": promise["created_at"]}},
    )
    await db.escalations.insert_one({
        "escalation_id": str(uuid4()), "account_id": promise["account_id"],
        "reason": "Promise-to-pay created; monitor due date",
        "status": "Monitoring", "created_at": promise["created_at"],
    })
    await append_audit(db, actor=actor or {"user_id": "system", "role": "System"}, action="Promise Created", entity="promises_to_pay", entity_id=promise["promise_id"], change_summary={"account_id": promise["account_id"], "promised_amount": promise["promised_amount"], "promised_date": str(promise["promised_date"])}, correlation_id=None)
    return promise


async def update_promise(db, promise_id: str, status_value: str, actor: dict | None = None) -> dict | None:
    if status_value not in VALID_PROMISE_STATUSES:
        raise ValueError("Invalid promise status")
    promise = await db.promises_to_pay.find_one({"promise_id": promise_id})
    if not promise:
        return None
    if status_value == "Fulfilled":
        successful = await db.payment_transactions.find_one({
            "account_id": promise["account_id"],
            "status": "Successful",
            "verified": True,
        })
        if not successful:
            raise ValueError("A promise can only be fulfilled after a verified successful payment")
    now = datetime.now(timezone.utc)
    await db.promises_to_pay.update_one({"promise_id": promise_id}, {"$set": {"status": status_value, "updated_at": now}})
    await append_audit(db, actor=actor or {"user_id": "system", "role": "System"}, action="Promise Status Changed", entity="promises_to_pay", entity_id=promise_id, change_summary={"previous_status": promise.get("status"), "new_status": status_value}, correlation_id=None)
    await append_audit(db, actor={"user_id": "system", "role": "System"}, action="Promise Status Changed", entity="promises_to_pay", entity_id=promise_id, change_summary={"previous_status": promise.get("status"), "new_status": status_value}, correlation_id=None)
    promise["status"] = status_value
    return promise


async def detect_broken_promises(db, as_of: datetime) -> list:
    cursor = db.promises_to_pay.find({"status": "Pending"})
    promises = await cursor.to_list(length=None)
    broken = []
    for promise in promises:
        promised_date = promise["promised_date"]
        if isinstance(promised_date, str):
            try:
                promised_date = datetime.fromisoformat(promised_date.replace("Z", "+00:00"))
            except ValueError:
                continue
        if promised_date.tzinfo is None:
            promised_date = promised_date.replace(tzinfo=timezone.utc)
        if promised_date < as_of:
            payment_cursor = db.payment_transactions.find({"account_id": promise["account_id"], "status": "Successful", "verified": True})
            successful_payments = await payment_cursor.to_list(length=None)
            if successful_payments:
                await db.promises_to_pay.update_one({"promise_id": promise["promise_id"]}, {"$set": {"status": "Fulfilled", "updated_at": as_of}})
                continue
            await db.promises_to_pay.update_one({"promise_id": promise["promise_id"]}, {"$set": {"status": "Broken", "updated_at": as_of}})
            await db.escalations.insert_one({
                "escalation_id": str(uuid4()), "account_id": promise["account_id"],
                "reason": "Promise due date passed without a recorded fulfilled promise",
                "status": "Open", "level": 2, "created_at": as_of,
            })
            broken.append(promise["promise_id"])
    return broken

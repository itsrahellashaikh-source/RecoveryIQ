import hashlib
import hmac
import os
from datetime import datetime, timezone
from uuid import uuid4

from app.services.audit_service import append_audit


ALLOWED_TRANSITIONS = {
    "Pending": {"Successful", "Failed", "Reversed", "Refunded"},
    "Successful": {"Reversed", "Refunded"},
    "Failed": set(),
    "Reversed": set(),
    "Refunded": set(),
}


class PaymentProvider:
    async def create_request(self, request: dict) -> dict:
        raise NotImplementedError


class MockPaymentProvider(PaymentProvider):
    async def create_request(self, request: dict) -> dict:
        return {
            "provider_reference": f"MOCK-{uuid4()}",
            "status": "Pending",
            "is_simulated": True,
        }


async def create_payment_request(db, payload: dict, actor: dict | None = None) -> dict:
    existing = await db.payment_requests.find_one({"idempotency_key": payload["idempotency_key"]})
    if existing:
        existing.pop("_id", None)
        existing["idempotent_replay"] = True
        return existing

    now = datetime.now(timezone.utc)
    provider_result = await MockPaymentProvider().create_request(payload)
    request = dict(payload)
    request["payment_request_id"] = str(uuid4())
    request["provider_reference"] = provider_result["provider_reference"]
    request["status"] = "Pending"
    request["is_simulated"] = True
    request["created_at"] = now
    request["updated_at"] = now
    await db.payment_requests.insert_one(request)
    await db.payment_transactions.insert_one({
        "transaction_id": str(uuid4()),
        "account_id": payload["account_id"],
        "borrower_id": payload["borrower_id"],
        "payment_request_id": request["payment_request_id"],
        "transaction_reference": provider_result["provider_reference"],
        "amount": payload["amount"],
        "currency": payload["currency"],
        "status": "Pending",
        "verified": False,
        "is_simulated": True,
        "provider_event_id": None,
        "created_at": now,
        "updated_at": now,
    })
    await append_audit(db, actor=actor or {"user_id": "system", "role": "System"}, action="Payment Request Created", entity="payment_requests", entity_id=request["payment_request_id"], change_summary={"account_id": request["account_id"], "amount": request["amount"], "status": "Pending", "simulated": True}, correlation_id=request["idempotency_key"])
    request.pop("_id", None)
    return request


async def reconcile_payment(db, transaction_reference: str, status_value: str, provider_event_id: str | None = None) -> dict | None:
    if status_value not in {"Pending", "Successful", "Failed", "Reversed", "Refunded"}:
        raise ValueError("Invalid payment status")

    transaction = await db.payment_transactions.find_one({"transaction_reference": transaction_reference})
    if not transaction:
        return None
    if provider_event_id and transaction.get("provider_event_id") == provider_event_id:
        transaction.pop("_id", None)
        return transaction

    previous = transaction.get("status", "Pending")
    if status_value not in ALLOWED_TRANSITIONS.get(previous, set()) and status_value != previous:
        raise ValueError(f"Invalid payment transition: {previous} -> {status_value}")

    now = datetime.now(timezone.utc)
    update = {
        "status": status_value,
        "provider_event_id": provider_event_id,
        "updated_at": now,
    }
    if status_value == "Successful":
        update["verified"] = True
    await db.payment_transactions.update_one({"transaction_reference": transaction_reference}, {"$set": update})

    if status_value == "Successful":
        await db.recovery_cases.update_one(
            {"account_id": transaction["account_id"]},
            {"$set": {"updated_at": now}},
        )

    transaction.update(update)
    await append_audit(db, actor={"user_id": "system", "role": "System"}, action="Payment Status Changed", entity="payment_transactions", entity_id=transaction_reference, change_summary={"previous_status": previous, "new_status": status_value, "verified": update.get("verified", transaction.get("verified", False))}, correlation_id=provider_event_id)
    transaction.pop("_id", None)
    return transaction


def verify_webhook_signature(raw_body: bytes, signature: str, secret: str | None = None) -> bool:
    resolved_secret = secret or os.getenv("PAYMENT_WEBHOOK_SECRET")
    if not resolved_secret:
        return False
    expected = hmac.new(resolved_secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)

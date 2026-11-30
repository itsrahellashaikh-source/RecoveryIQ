from datetime import datetime, timezone
import hashlib
import hmac
import os
from uuid import uuid4

from app.services.audit_service import append_audit


async def create_campaign(db, payload: dict, actor: dict | None = None) -> dict:
    eligible = []
    for account_id in payload["target_account_ids"]:
        case = await db.recovery_cases.find_one({"account_id": account_id})
        if not case:
            continue
        if case.get("communication_consent") is not True:
            continue
        if case.get("preferred_contact_channel") and payload["channel"] == "SMS" and case["preferred_contact_channel"] not in {"SMS", "Phone Call"}:
            continue
        if case.get("preferred_contact_channel") and payload["channel"] == case.get("preferred_contact_channel"):
            eligible.append(account_id)
        elif not case.get("preferred_contact_channel"):
            eligible.append(account_id)

    campaign = dict(payload)
    campaign["campaign_id"] = str(uuid4())
    campaign["status"] = "Scheduled"
    campaign["eligible_account_ids"] = eligible
    campaign["created_at"] = datetime.now(timezone.utc)
    await db.digital_campaigns.insert_one(campaign)
    await append_audit(db, actor=actor or {"user_id": "system", "role": "System"}, action="Campaign Created", entity="digital_campaigns", entity_id=campaign["campaign_id"], change_summary={"channel": campaign["channel"], "eligible_accounts": len(eligible)}, correlation_id=None)

    for account_id in eligible:
        existing = await db.message_logs.find_one({"campaign_id": campaign["campaign_id"], "account_id": account_id})
        if existing:
            continue
        await db.message_logs.insert_one({
            "message_id": str(uuid4()),
            "campaign_id": campaign["campaign_id"],
            "account_id": account_id,
            "channel": payload["channel"],
            "delivery_state": "queued",
            "provider_message_id": None,
            "created_at": datetime.now(timezone.utc),
        })
    return campaign


async def update_campaign(db, campaign_id: str, updates: dict, actor: dict | None = None) -> dict | None:
    campaign = await db.digital_campaigns.find_one({"campaign_id": campaign_id})
    if not campaign:
        return None
    if campaign.get("status") not in {"Draft", "Scheduled"}:
        raise ValueError("Only draft or scheduled campaigns can be edited.")
    if not updates:
        raise ValueError("Provide at least one campaign field to update.")
    updates = {key: value for key, value in updates.items() if value is not None}
    if not updates:
        raise ValueError("Provide at least one campaign field to update.")
    updates["updated_at"] = datetime.now(timezone.utc)
    await db.digital_campaigns.update_one({"campaign_id": campaign_id}, {"$set": updates})
    campaign.update(updates)
    await append_audit(
        db, actor=actor or {"user_id": "system", "role": "System"},
        action="Campaign Updated", entity="digital_campaigns", entity_id=campaign_id,
        change_summary={"fields": sorted(key for key in updates if key != "updated_at")},
        correlation_id=None,
    )
    return campaign


async def update_campaign_status(db, campaign_id: str, status: str, actor: dict | None = None) -> dict | None:
    allowed_transitions = {
        "Draft": {"Scheduled", "Cancelled"},
        "Scheduled": {"Paused", "Cancelled"},
        "Active": {"Paused", "Cancelled"},
        "Paused": {"Scheduled", "Cancelled"},
    }
    campaign = await db.digital_campaigns.find_one({"campaign_id": campaign_id})
    if not campaign:
        return None
    previous = campaign.get("status")
    if status not in allowed_transitions.get(previous, set()):
        raise ValueError(f"Campaign status cannot transition from {previous} to {status}.")
    next_status = campaign.get("paused_from_status", "Scheduled") if previous == "Paused" and status == "Scheduled" else status
    now = datetime.now(timezone.utc)
    updates = {"status": next_status, "updated_at": now}
    if status == "Paused":
        updates["paused_from_status"] = previous
    elif previous == "Paused":
        updates["paused_from_status"] = None
    await db.digital_campaigns.update_one(
        {"campaign_id": campaign_id},
        {"$set": updates},
    )
    campaign.update(updates)
    await append_audit(
        db, actor=actor or {"user_id": "system", "role": "System"},
        action="Campaign Status Changed", entity="digital_campaigns", entity_id=campaign_id,
        change_summary={"previous_status": previous, "new_status": next_status},
        correlation_id=None,
    )
    return campaign


async def update_message_delivery(db, campaign_id: str, message_id: str, delivery_state: str, provider_message_id: str | None = None) -> dict | None:
    if delivery_state not in {"queued", "sent", "delivered", "failed", "unknown"}:
        raise ValueError("Invalid message delivery state")
    message = await db.message_logs.find_one({"campaign_id": campaign_id, "message_id": message_id})
    if not message:
        return None
    if message.get("delivery_state") == delivery_state and message.get("provider_message_id") == provider_message_id:
        return message
    update = {"delivery_state": delivery_state, "provider_message_id": provider_message_id, "updated_at": datetime.now(timezone.utc)}
    await db.message_logs.update_one({"campaign_id": campaign_id, "message_id": message_id}, {"$set": update})
    message.update(update)
    await append_audit(db, actor={"user_id": "system", "role": "System"}, action="Campaign Message Delivery Changed", entity="message_logs", entity_id=message_id, change_summary={"campaign_id": campaign_id, "delivery_state": delivery_state, "provider_message_id": provider_message_id}, correlation_id=provider_message_id)
    return message


async def retry_failed_message(db, campaign_id: str, message_id: str) -> dict | None:
    message = await db.message_logs.find_one({"campaign_id": campaign_id, "message_id": message_id})
    if not message:
        return None
    if message.get("delivery_state") != "failed":
        raise ValueError("Only failed messages can be retried")
    update = {"delivery_state": "queued", "provider_message_id": None, "retry_count": int(message.get("retry_count", 0)) + 1, "updated_at": datetime.now(timezone.utc)}
    await db.message_logs.update_one({"campaign_id": campaign_id, "message_id": message_id}, {"$set": update})
    message.update(update)
    await append_audit(db, actor={"user_id": "system", "role": "System"}, action="Campaign Message Retried", entity="message_logs", entity_id=message_id, change_summary={"campaign_id": campaign_id, "delivery_state": "queued", "retry_count": update["retry_count"]}, correlation_id=None)
    return message


def verify_delivery_signature(campaign_id: str, message_id: str, delivery_state: str, provider_message_id: str | None, signature: str | None, secret: str | None = None) -> bool:
    resolved_secret = secret or os.getenv("CAMPAIGN_WEBHOOK_SECRET")
    if not resolved_secret or not signature:
        return False
    payload = "|".join((campaign_id, message_id, delivery_state, provider_message_id or "")).encode("utf-8")
    expected = hmac.new(resolved_secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)

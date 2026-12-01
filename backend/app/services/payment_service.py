import hashlib
import hmac
import json
import os
from datetime import datetime, timezone
from uuid import uuid4

import httpx

from app.database.supabase_client import DuplicateRecordError
from app.services.audit_service import append_audit


ALLOWED_TRANSITIONS = {
    "Pending": {"Successful", "Failed", "Cancelled", "Reversed", "Refunded"},
    "Failed": {"Pending", "Successful"},
    "Cancelled": {"Pending", "Successful"},
    "Successful": {"Reversed", "Refunded"},
    "Reversed": set(),
    "Refunded": set(),
}


class PaymentConfigurationError(RuntimeError):
    """Raised when Razorpay credentials are missing or unconfigured."""


class PaymentDisabledError(PermissionError):
    """Raised when Demo Payment Mode is disabled in the current environment."""


class PaymentConflictError(ValueError):
    """Raised on duplicate payment or already-paid order conflict."""


class PaymentSignatureError(ValueError):
    """Raised when a Razorpay payment or webhook signature fails verification."""


def is_demo_payment_enabled() -> bool:
    """Return True only when Demo Payment Mode is allowed (disabled by default in production)."""
    explicit = os.getenv("RECOVERYIQ_ENABLE_DEMO_PAYMENTS")
    if explicit is not None and explicit.strip() != "":
        return explicit.strip().lower() in {"1", "true", "yes"}
    env_name = (
        os.getenv("RECOVERYIQ_ENV")
        or os.getenv("APP_ENV")
        or os.getenv("ENVIRONMENT")
        or "development"
    ).strip().lower()
    return env_name not in {"prod", "production"}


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


def _iso_or_none(value: datetime | str | None) -> str | None:
    if value is None:
        return None
    return value.isoformat() if hasattr(value, "isoformat") else str(value)


def build_receipt_number(transaction: dict) -> str:
    raw = str(transaction.get("transaction_id") or transaction.get("transaction_reference") or "00000000")
    token = "".join(ch for ch in raw if ch.isalnum()).upper()[:10]
    return f"RCPT-{token}"


def build_payment_receipt(transaction: dict) -> dict:
    is_simulated = bool(transaction.get("is_simulated"))
    return {
        "brand": "RecoverIQ",
        "receipt_number": build_receipt_number(transaction),
        "account_id": transaction["account_id"],
        "borrower_id": transaction["borrower_id"],
        "amount": round(float(transaction["amount"]), 2),
        "currency": transaction.get("currency", "INR"),
        "payment_date": _iso_or_none(transaction.get("paid_at") or transaction.get("updated_at") or transaction.get("created_at")),
        "razorpay_payment_id": transaction.get("provider_event_id") or "",
        "razorpay_order_id": transaction.get("transaction_reference") or "",
        "transaction_id": transaction.get("transaction_id") or "",
        "status": transaction.get("status", "Successful"),
        "verified": bool(transaction.get("verified")),
        "provider": "Demo" if is_simulated else "Razorpay",
        "is_simulated": is_simulated,
    }


def _razorpay_credentials() -> tuple[str, str]:
    key_id = (os.getenv("RAZORPAY_KEY_ID") or "").strip()
    key_secret = (os.getenv("RAZORPAY_KEY_SECRET") or "").strip()
    placeholders = {"", "your-razorpay-key-id", "your-razorpay-key-secret", "rzp_test_placeholder"}
    if key_id in placeholders or key_secret in placeholders:
        raise PaymentConfigurationError(
            "Razorpay credentials are not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in backend/.env."
        )
    return key_id, key_secret


def calculate_authoritative_amount(case: dict, payment_option: str, custom_amount: float | None = None) -> tuple[float, int]:
    outstanding = round(float(case.get("outstanding_amount", 0) or 0), 2)
    emi = round(float(case.get("emi_amount", 0) or 0), 2)
    if outstanding <= 0 or case.get("recovery_status") == "Resolved":
        raise ValueError("Recovery case has no remaining outstanding balance.")

    if payment_option == "emi":
        amount = min(emi, outstanding) if emi > 0 else outstanding
    elif payment_option == "full_outstanding":
        amount = outstanding
    elif payment_option == "custom":
        if custom_amount is None or float(custom_amount) <= 0:
            raise ValueError("Custom payment amount must be greater than zero.")
        if round(float(custom_amount), 2) > outstanding:
            raise ValueError("Payment amount cannot exceed the remaining outstanding balance.")
        amount = round(float(custom_amount), 2)
    else:
        raise ValueError("Unsupported payment option.")

    amount_paise = int(round(amount * 100))
    if amount_paise < 100:
        raise ValueError("Minimum Razorpay payment amount is INR 1.00.")
    return round(amount_paise / 100, 2), amount_paise


async def _create_remote_razorpay_order(
    key_id: str,
    key_secret: str,
    amount_paise: int,
    currency: str,
    receipt: str,
    notes: dict[str, str],
) -> dict:
    async with httpx.AsyncClient(timeout=15.0) as client:
        response = await client.post(
            "https://api.razorpay.com/v1/orders",
            auth=(key_id, key_secret),
            json={
                "amount": amount_paise,
                "currency": currency,
                "receipt": receipt[:40],
                "notes": notes,
            },
        )
    if response.status_code >= 400:
        detail = response.text
        try:
            err = response.json().get("error", {})
            detail = err.get("description") or err.get("reason") or detail
        except Exception:
            pass
        raise RuntimeError(f"Razorpay order creation failed: {detail}")
    return response.json()


async def _create_remote_razorpay_payment_link(
    key_id: str,
    key_secret: str,
    amount_paise: int,
    currency: str,
    reference_id: str,
    description: str,
    customer: dict[str, str],
    notes: dict[str, str],
) -> dict:
    payload: dict = {
        "amount": amount_paise,
        "currency": currency,
        "accept_partial": False,
        "reference_id": reference_id[:40],
        "description": description[:255],
        "notes": notes,
    }
    clean_customer = {k: v for k, v in customer.items() if v}
    if clean_customer:
        payload["customer"] = clean_customer
    async with httpx.AsyncClient(timeout=15.0) as client:
        response = await client.post(
            "https://api.razorpay.com/v1/payment_links",
            auth=(key_id, key_secret),
            json=payload,
        )
    if response.status_code >= 400:
        detail = response.text
        try:
            err = response.json().get("error", {})
            detail = err.get("description") or err.get("reason") or detail
        except Exception:
            pass
        raise RuntimeError(f"Razorpay payment link creation failed: {detail}")
    return response.json()


def verify_razorpay_payment_signature(
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: str,
    secret: str | None = None,
) -> bool:
    resolved_secret = secret or (os.getenv("RAZORPAY_KEY_SECRET") or "").strip()
    if not resolved_secret or not razorpay_order_id or not razorpay_payment_id or not razorpay_signature:
        return False
    payload = f"{razorpay_order_id}|{razorpay_payment_id}".encode("utf-8")
    expected = hmac.new(resolved_secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, razorpay_signature)


def verify_razorpay_webhook_signature(
    raw_body: bytes,
    signature: str,
    secret: str | None = None,
) -> bool:
    resolved_secret = (secret or os.getenv("RAZORPAY_WEBHOOK_SECRET") or "").strip()
    if not resolved_secret or not signature:
        return False
    expected = hmac.new(resolved_secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)


async def create_razorpay_order(db, payload: dict, actor: dict | None = None) -> dict:
    existing = await db.payment_requests.find_one({"idempotency_key": payload["idempotency_key"]})
    if existing:
        existing.pop("_id", None)
        if existing.get("status") == "Successful":
            raise PaymentConflictError("This payment order has already been completed.")
        key_id = (os.getenv("RAZORPAY_KEY_ID") or "").strip()
        amount = float(existing["amount"])
        return {
            "key_id": key_id,
            "order_id": existing["provider_reference"],
            "amount": amount,
            "amount_paise": int(round(amount * 100)),
            "currency": existing.get("currency", "INR"),
            "payment_request_id": existing["payment_request_id"],
            "account_id": existing["account_id"],
            "borrower_id": existing["borrower_id"],
            "status": existing.get("status", "Pending"),
            "idempotent_replay": True,
        }

    case = await db.recovery_cases.find_one({"account_id": payload["account_id"]})
    if not case:
        raise LookupError("Recovery case not found")

    amount, amount_paise = calculate_authoritative_amount(
        case,
        payload.get("payment_option", "emi"),
        payload.get("custom_amount"),
    )
    key_id, key_secret = _razorpay_credentials()

    payment_request_id = str(uuid4())
    currency = payload.get("currency", "INR")
    rzp_order = await _create_remote_razorpay_order(
        key_id=key_id,
        key_secret=key_secret,
        amount_paise=amount_paise,
        currency=currency,
        receipt=f"rc_{payment_request_id[:30]}",
        notes={
            "account_id": case["account_id"],
            "borrower_id": case["borrower_id"],
            "payment_option": payload.get("payment_option", "emi"),
        },
    )
    order_id = rzp_order["id"]
    now = datetime.now(timezone.utc)

    request_doc = {
        "payment_request_id": payment_request_id,
        "account_id": case["account_id"],
        "borrower_id": case["borrower_id"],
        "amount": amount,
        "currency": currency,
        "idempotency_key": payload["idempotency_key"],
        "provider_reference": order_id,
        "status": "Pending",
        "is_simulated": False,
        "created_at": now,
        "updated_at": now,
    }
    await db.payment_requests.insert_one(request_doc)
    await db.payment_transactions.insert_one({
        "transaction_id": str(uuid4()),
        "account_id": case["account_id"],
        "borrower_id": case["borrower_id"],
        "payment_request_id": payment_request_id,
        "transaction_reference": order_id,
        "amount": amount,
        "currency": currency,
        "status": "Pending",
        "verified": False,
        "is_simulated": False,
        "provider_event_id": None,
        "agent_id": (actor or {}).get("agent_id") or (actor or {}).get("user_id"),
        "created_at": now,
        "updated_at": now,
    })
    await append_audit(
        db,
        actor=actor or {"user_id": "system", "role": "System"},
        action="Razorpay Order Created",
        entity="payment_requests",
        entity_id=payment_request_id,
        change_summary={
            "account_id": case["account_id"],
            "order_id": order_id,
            "amount": amount,
            "currency": currency,
            "payment_option": payload.get("payment_option", "emi"),
        },
        correlation_id=payload["idempotency_key"],
    )
    return {
        "key_id": key_id,
        "order_id": order_id,
        "amount": amount,
        "amount_paise": amount_paise,
        "currency": currency,
        "payment_request_id": payment_request_id,
        "account_id": case["account_id"],
        "borrower_id": case["borrower_id"],
        "status": "Pending",
        "idempotent_replay": False,
    }


async def create_razorpay_payment_link(db, payload: dict, actor: dict | None = None) -> dict:
    existing = await db.payment_requests.find_one({"idempotency_key": payload["idempotency_key"]})
    if existing:
        existing.pop("_id", None)
        if existing.get("status") == "Successful":
            raise PaymentConflictError("This payment link has already been paid.")
        amount = float(existing["amount"])
        return {
            "payment_link_id": existing["provider_reference"],
            "short_url": None,
            "amount": amount,
            "amount_paise": int(round(amount * 100)),
            "currency": existing.get("currency", "INR"),
            "payment_request_id": existing["payment_request_id"],
            "account_id": existing["account_id"],
            "borrower_id": existing["borrower_id"],
            "status": existing.get("status", "Pending"),
            "idempotent_replay": True,
        }

    case = await db.recovery_cases.find_one({"account_id": payload["account_id"]})
    if not case:
        raise LookupError("Recovery case not found")

    amount, amount_paise = calculate_authoritative_amount(
        case,
        payload.get("payment_option", "emi"),
        payload.get("custom_amount"),
    )
    key_id, key_secret = _razorpay_credentials()

    payment_request_id = str(uuid4())
    currency = payload.get("currency", "INR")
    link_res = await _create_remote_razorpay_payment_link(
        key_id=key_id,
        key_secret=key_secret,
        amount_paise=amount_paise,
        currency=currency,
        reference_id=f"pl_{payment_request_id[:30]}",
        description=f"RecoverIQ Loan Recovery · {case['account_id']}",
        customer={
            "name": (payload.get("customer_name") or "").strip(),
            "email": (payload.get("customer_email") or "").strip(),
            "contact": (payload.get("customer_contact") or "").strip(),
        },
        notes={
            "account_id": case["account_id"],
            "borrower_id": case["borrower_id"],
            "payment_request_id": payment_request_id,
        },
    )
    link_id = link_res["id"]
    short_url = link_res.get("short_url")
    now = datetime.now(timezone.utc)

    await db.payment_requests.insert_one({
        "payment_request_id": payment_request_id,
        "account_id": case["account_id"],
        "borrower_id": case["borrower_id"],
        "amount": amount,
        "currency": currency,
        "idempotency_key": payload["idempotency_key"],
        "provider_reference": link_id,
        "status": "Pending",
        "is_simulated": False,
        "created_at": now,
        "updated_at": now,
    })
    await db.payment_transactions.insert_one({
        "transaction_id": str(uuid4()),
        "account_id": case["account_id"],
        "borrower_id": case["borrower_id"],
        "payment_request_id": payment_request_id,
        "transaction_reference": link_id,
        "amount": amount,
        "currency": currency,
        "status": "Pending",
        "verified": False,
        "is_simulated": False,
        "provider_event_id": None,
        "agent_id": (actor or {}).get("agent_id") or (actor or {}).get("user_id"),
        "created_at": now,
        "updated_at": now,
    })
    await append_audit(
        db,
        actor=actor or {"user_id": "system", "role": "System"},
        action="Razorpay Payment Link Created",
        entity="payment_requests",
        entity_id=payment_request_id,
        change_summary={
            "account_id": case["account_id"],
            "payment_link_id": link_id,
            "amount": amount,
            "currency": currency,
        },
        correlation_id=payload["idempotency_key"],
    )
    return {
        "payment_link_id": link_id,
        "short_url": short_url,
        "amount": amount,
        "amount_paise": amount_paise,
        "currency": currency,
        "payment_request_id": payment_request_id,
        "account_id": case["account_id"],
        "borrower_id": case["borrower_id"],
        "status": "Pending",
        "idempotent_replay": False,
    }


async def _mark_order_verified_and_credit_case(
    db,
    order_id: str,
    payment_id: str,
    actor: dict | None = None,
    event_source: str = "checkout_verify",
) -> dict:
    transaction = await db.payment_transactions.find_one({"transaction_reference": order_id})
    if not transaction:
        raise LookupError("Payment order not found")

    if transaction.get("verified") is True and transaction.get("status") == "Successful":
        if transaction.get("provider_event_id") == payment_id:
            transaction.pop("_id", None)
            return {
                "status": "Successful",
                "verified": True,
                "already_verified": True,
                "transaction": transaction,
                "receipt": build_payment_receipt(transaction),
            }
        raise PaymentConflictError("Order has already been paid with another payment ID.")

    now = datetime.now(timezone.utc)
    update = {
        "status": "Successful",
        "verified": True,
        "provider_event_id": payment_id,
        "paid_at": now,
        "payment_date": now,
        "updated_at": now,
    }
    await db.payment_transactions.update_one({"transaction_reference": order_id}, {"$set": update})
    await db.payment_requests.update_one({"provider_reference": order_id}, {"$set": {"status": "Successful", "updated_at": now}})

    case = await db.recovery_cases.find_one({"account_id": transaction["account_id"]})
    if case:
        paid_rupees = round(float(transaction["amount"]))
        previous_status = case.get("recovery_status")
        new_recovered = int(case.get("recovered_amount", 0) or 0) + paid_rupees
        new_outstanding = max(0, int(case.get("outstanding_amount", 0) or 0) - paid_rupees)
        new_status = "Resolved" if new_outstanding == 0 else "Partially Recovered"
        await db.recovery_cases.update_one(
            {"account_id": case["account_id"]},
            {"$set": {
                "recovered_amount": new_recovered,
                "outstanding_amount": new_outstanding,
                "recovery_status": new_status,
                "last_payment_date": now.date().isoformat(),
                "updated_at": now,
            }},
        )
        await db.case_lifecycle.insert_one({
            "event_id": str(uuid4()),
            "account_id": case["account_id"],
            "event_type": "payment_verified",
            "previous_value": previous_status,
            "new_value": new_status,
            "reason": (
                f"Demo payment {payment_id} simulated for order {order_id} (no real money transferred)"
                if (event_source == "demo_checkout" or transaction.get("is_simulated"))
                else f"Razorpay payment {payment_id} verified for order {order_id}"
            ),
            "timestamp": now,
        })

    transaction.update(update)
    transaction.pop("_id", None)
    is_demo_tx = event_source == "demo_checkout" or bool(transaction.get("is_simulated"))
    await append_audit(
        db,
        actor=actor or {"user_id": "system", "role": "System"},
        action="Demo Payment Verified" if is_demo_tx else "Razorpay Payment Verified",
        entity="payment_transactions",
        entity_id=order_id,
        change_summary={
            "payment_id": payment_id,
            "amount": transaction["amount"],
            "status": "Successful",
            "verified": True,
            "provider": "Demo" if is_demo_tx else "Razorpay",
            "source": event_source,
        },
        correlation_id=payment_id,
    )
    return {
        "status": "Successful",
        "verified": True,
        "already_verified": False,
        "transaction": transaction,
        "receipt": build_payment_receipt(transaction),
    }


async def verify_and_complete_razorpay_payment(
    db,
    order_id: str,
    payment_id: str,
    signature: str,
    actor: dict | None = None,
) -> dict:
    _, key_secret = _razorpay_credentials()
    if not verify_razorpay_payment_signature(order_id, payment_id, signature, key_secret):
        await append_audit(
            db,
            actor=actor or {"user_id": "system", "role": "System"},
            action="Razorpay Signature Verification Failed",
            entity="payment_transactions",
            entity_id=order_id,
            change_summary={"payment_id": payment_id, "verified": False},
            correlation_id=payment_id,
        )
        raise PaymentSignatureError("Invalid Razorpay payment signature.")
    return await _mark_order_verified_and_credit_case(db, order_id, payment_id, actor=actor, event_source="checkout_verify")


async def get_payment_receipt(db, reference: str) -> dict:
    transaction = await db.payment_transactions.find_one({"transaction_reference": reference})
    if not transaction:
        transaction = await db.payment_transactions.find_one({"transaction_id": reference})
    if not transaction:
        transaction = await db.payment_transactions.find_one({"provider_event_id": reference})
    if not transaction:
        raise LookupError("Payment transaction not found")
    if not (transaction.get("verified") is True and transaction.get("status") == "Successful"):
        raise PaymentConflictError("Digital receipt is only available for verified successful payments.")
    return build_payment_receipt(transaction)


async def mark_razorpay_payment_failed_or_cancelled(
    db,
    order_id: str,
    status_value: str,
    reason: str | None = None,
    payment_id: str | None = None,
    actor: dict | None = None,
) -> dict:
    if status_value not in {"Failed", "Cancelled"}:
        raise ValueError("Status must be Failed or Cancelled.")
    transaction = await db.payment_transactions.find_one({"transaction_reference": order_id})
    if not transaction:
        raise LookupError("Payment order not found")
    if transaction.get("verified") is True and transaction.get("status") == "Successful":
        raise PaymentConflictError("Order has already been paid and verified.")

    now = datetime.now(timezone.utc)
    update = {
        "status": status_value,
        "verified": False,
        "updated_at": now,
    }
    if payment_id:
        update["provider_event_id"] = payment_id
    await db.payment_transactions.update_one({"transaction_reference": order_id}, {"$set": update})
    await db.payment_requests.update_one({"provider_reference": order_id}, {"$set": {"status": status_value, "updated_at": now}})
    transaction.update(update)
    transaction.pop("_id", None)
    is_demo_tx = bool(transaction.get("is_simulated"))
    await append_audit(
        db,
        actor=actor or {"user_id": "system", "role": "System"},
        action=f"{'Demo' if is_demo_tx else 'Razorpay'} Payment {status_value}",
        entity="payment_transactions",
        entity_id=order_id,
        change_summary={
            "status": status_value,
            "reason": reason,
            "payment_id": payment_id,
            "provider": "Demo" if is_demo_tx else "Razorpay",
        },
        correlation_id=payment_id,
    )
    return transaction


async def _replay_demo_request(db, existing_request: dict) -> dict:
    existing_request.pop("_id", None)
    order_ref = existing_request["provider_reference"]
    existing_tx = await db.payment_transactions.find_one({"transaction_reference": order_ref})
    if existing_tx:
        existing_tx.pop("_id", None)
        is_verified_success = existing_tx.get("verified") is True and existing_tx.get("status") == "Successful"
        return {
            "status": existing_tx.get("status", existing_request.get("status", "Pending")),
            "verified": is_verified_success,
            "already_verified": is_verified_success,
            "idempotent_replay": True,
            "provider": "Demo",
            "is_simulated": True,
            "transaction": existing_tx,
            "receipt": build_payment_receipt(existing_tx) if is_verified_success else None,
        }
    return {
        "status": existing_request.get("status", "Pending"),
        "verified": False,
        "already_verified": False,
        "idempotent_replay": True,
        "provider": "Demo",
        "is_simulated": True,
        "transaction": existing_request,
        "receipt": None,
    }


async def process_demo_payment(db, payload: dict, actor: dict | None = None) -> dict:
    """Record a simulated Demo Payment in existing tables without calling Razorpay."""
    if not is_demo_payment_enabled():
        raise PaymentDisabledError("Demo Payment Mode is disabled in this environment.")

    existing = await db.payment_requests.find_one({"idempotency_key": payload["idempotency_key"]})
    if existing:
        return await _replay_demo_request(db, existing)

    case = await db.recovery_cases.find_one({"account_id": payload["account_id"]})
    if not case:
        raise LookupError("Recovery case not found")

    amount, _ = calculate_authoritative_amount(
        case,
        payload.get("payment_option", "emi"),
        payload.get("custom_amount"),
    )
    outcome = payload["outcome"]
    now = datetime.now(timezone.utc)
    payment_request_id = str(uuid4())
    demo_order_ref = f"demo_order_{uuid4().hex[:14]}"
    demo_pay_ref = f"demo_pay_{uuid4().hex[:14]}"
    currency = payload.get("currency", "INR")

    request_doc = {
        "payment_request_id": payment_request_id,
        "account_id": case["account_id"],
        "borrower_id": case["borrower_id"],
        "amount": amount,
        "currency": currency,
        "idempotency_key": payload["idempotency_key"],
        "provider_reference": demo_order_ref,
        "status": "Pending",
        "is_simulated": True,
        "created_at": now,
        "updated_at": now,
    }
    try:
        await db.payment_requests.insert_one(request_doc)
    except DuplicateRecordError:
        existing_retry = await db.payment_requests.find_one({"idempotency_key": payload["idempotency_key"]})
        if existing_retry:
            return await _replay_demo_request(db, existing_retry)
        raise

    await db.payment_transactions.insert_one({
        "transaction_id": str(uuid4()),
        "account_id": case["account_id"],
        "borrower_id": case["borrower_id"],
        "payment_request_id": payment_request_id,
        "transaction_reference": demo_order_ref,
        "amount": amount,
        "currency": currency,
        "status": "Pending",
        "verified": False,
        "is_simulated": True,
        "provider_event_id": None,
        "agent_id": (actor or {}).get("agent_id") or (actor or {}).get("user_id"),
        "created_at": now,
        "updated_at": now,
    })
    await append_audit(
        db,
        actor=actor or {"user_id": "system", "role": "System"},
        action="Demo Payment Initiated",
        entity="payment_requests",
        entity_id=payment_request_id,
        change_summary={
            "account_id": case["account_id"],
            "order_reference": demo_order_ref,
            "amount": amount,
            "currency": currency,
            "provider": "Demo",
            "requested_outcome": outcome,
        },
        correlation_id=payload["idempotency_key"],
    )

    if outcome == "Successful":
        result = await _mark_order_verified_and_credit_case(
            db,
            demo_order_ref,
            demo_pay_ref,
            actor=actor,
            event_source="demo_checkout",
        )
        return {
            **result,
            "idempotent_replay": False,
            "provider": "Demo",
            "is_simulated": True,
        }

    tx = await mark_razorpay_payment_failed_or_cancelled(
        db,
        order_id=demo_order_ref,
        status_value=outcome,
        reason=payload.get("reason") or f"Demo payment {outcome.lower()} (simulated)",
        payment_id=None,
        actor=actor,
    )
    return {
        "status": outcome,
        "verified": False,
        "already_verified": False,
        "idempotent_replay": False,
        "provider": "Demo",
        "is_simulated": True,
        "transaction": tx,
        "receipt": None,
    }


async def process_razorpay_webhook_event(db, raw_body: bytes, signature: str | None) -> dict:
    if not signature or not verify_razorpay_webhook_signature(raw_body, signature):
        raise PaymentSignatureError("Invalid Razorpay webhook signature.")
    payload = json.loads(raw_body.decode("utf-8"))
    event_type = payload.get("event", "")
    payment_entity = ((payload.get("payload") or {}).get("payment") or {}).get("entity") or {}
    order_entity = ((payload.get("payload") or {}).get("order") or {}).get("entity") or {}
    link_entity = ((payload.get("payload") or {}).get("payment_link") or {}).get("entity") or {}
    order_id = link_entity.get("id") or payment_entity.get("order_id") or order_entity.get("id")
    payment_id = payment_entity.get("id")

    if not order_id:
        return {"status": "ignored", "event": event_type}

    if event_type in {"payment.captured", "order.paid", "payment_link.paid"} and payment_id:
        lookup_ref = link_entity.get("id") if event_type == "payment_link.paid" else (payment_entity.get("order_id") or order_entity.get("id"))
        result = await _mark_order_verified_and_credit_case(db, lookup_ref, payment_id, event_source=f"webhook:{event_type}")
        return {"status": "processed", "event": event_type, **result}

    if event_type in {"payment.failed", "payment_link.cancelled", "payment_link.expired"}:
        mapped_status = "Cancelled" if event_type == "payment_link.cancelled" else "Failed"
        lookup_ref = link_entity.get("id") or payment_entity.get("order_id") or order_entity.get("id")
        try:
            tx = await mark_razorpay_payment_failed_or_cancelled(
                db,
                order_id=lookup_ref,
                status_value=mapped_status,
                reason=payment_entity.get("error_description") or payment_entity.get("error_reason") or event_type,
                payment_id=payment_id,
            )
            return {"status": "processed", "event": event_type, "transaction": tx}
        except (LookupError, PaymentConflictError):
            return {"status": "ignored", "event": event_type}

    return {"status": "ignored", "event": event_type}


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
    if status_value not in {"Pending", "Successful", "Failed", "Cancelled", "Reversed", "Refunded"}:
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

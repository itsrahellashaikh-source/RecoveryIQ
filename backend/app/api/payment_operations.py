from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Request

from app.database import supabase_client
from app.schemas.operations import (
    DemoPaymentCreate,
    PaymentRequestCreate,
    PaymentWebhook,
    RazorpayOrderCreate,
    RazorpayPaymentFailure,
    RazorpayPaymentLinkCreate,
    RazorpayPaymentVerify,
)
from app.services.payment_service import (
    PaymentConfigurationError,
    PaymentConflictError,
    PaymentDisabledError,
    PaymentSignatureError,
    create_payment_request,
    create_razorpay_order,
    create_razorpay_payment_link,
    get_payment_receipt,
    is_demo_payment_enabled,
    mark_razorpay_payment_failed_or_cancelled,
    process_demo_payment,
    process_razorpay_webhook_event,
    reconcile_payment,
    verify_and_complete_razorpay_payment,
    verify_webhook_signature,
)
from app.core.permissions import require_permission
from app.core.security import get_current_user


router = APIRouter(prefix="/operations/payments", tags=["payments"])

_UNSET = object()
database: Any = _UNSET


def require_database():
    db = supabase_client.database if database is _UNSET else database
    if db is None:
        raise HTTPException(status_code=503, detail="Supabase is not configured")
    return db


@router.post("/requests", dependencies=[Depends(require_permission("payments:manage"))])
async def create_request(payload: PaymentRequestCreate, current_user: dict = Depends(get_current_user)):
    db = require_database()
    case = await db.recovery_cases.find_one({"account_id": payload.account_id})
    if not case or case.get("borrower_id") != payload.borrower_id:
        raise HTTPException(status_code=404, detail="Recovery case not found")
    result = await create_payment_request(db, payload.model_dump(), actor=current_user)
    return result


@router.get("/requests", dependencies=[Depends(require_permission("payments:read"))])
async def list_requests(account_id: str | None = None):
    db = require_database()
    query = {"account_id": account_id} if account_id else {}
    items = await db.payment_requests.find(query).sort("created_at", -1).to_list(length=None)
    for item in items:
        item.pop("_id", None)
    return items


@router.get("/transactions", dependencies=[Depends(require_permission("payments:read"))])
async def list_transactions(account_id: str | None = None, status_value: str | None = None):
    db = require_database()
    query = {}
    if account_id:
        query["account_id"] = account_id
    if status_value:
        query["status"] = status_value
    items = await db.payment_transactions.find(query).sort("created_at", -1).to_list(length=None)
    for item in items:
        item.pop("_id", None)
    return items


@router.get("/receipt/{reference}", dependencies=[Depends(require_permission("payments:read"))])
async def payment_receipt(reference: str):
    db = require_database()
    try:
        return await get_payment_receipt(db, reference)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except PaymentConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc))


@router.post("/razorpay/order", dependencies=[Depends(require_permission("payments:manage"))])
async def razorpay_create_order(payload: RazorpayOrderCreate, current_user: dict = Depends(get_current_user)):
    db = require_database()
    try:
        return await create_razorpay_order(db, payload.model_dump(), actor=current_user)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except PaymentConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except PaymentConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc))


@router.post("/razorpay/payment-link", dependencies=[Depends(require_permission("payments:manage"))])
async def razorpay_create_payment_link(payload: RazorpayPaymentLinkCreate, current_user: dict = Depends(get_current_user)):
    db = require_database()
    try:
        return await create_razorpay_payment_link(db, payload.model_dump(), actor=current_user)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except PaymentConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except PaymentConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc))


@router.post("/razorpay/verify", dependencies=[Depends(require_permission("payments:manage"))])
async def razorpay_verify_payment(payload: RazorpayPaymentVerify, current_user: dict = Depends(get_current_user)):
    db = require_database()
    try:
        return await verify_and_complete_razorpay_payment(
            db,
            order_id=payload.razorpay_order_id,
            payment_id=payload.razorpay_payment_id,
            signature=payload.razorpay_signature,
            actor=current_user,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except PaymentConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except PaymentSignatureError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except PaymentConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


@router.post("/razorpay/failure", dependencies=[Depends(require_permission("payments:manage"))])
async def razorpay_payment_failure(payload: RazorpayPaymentFailure, current_user: dict = Depends(get_current_user)):
    db = require_database()
    try:
        return await mark_razorpay_payment_failed_or_cancelled(
            db,
            order_id=payload.razorpay_order_id,
            status_value=payload.status,
            reason=payload.reason,
            payment_id=payload.razorpay_payment_id,
            actor=current_user,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except PaymentConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.get("/demo/config", dependencies=[Depends(require_permission("payments:read"))])
async def demo_payment_config():
    return {"demo_payments_enabled": is_demo_payment_enabled()}


@router.post("/demo", dependencies=[Depends(require_permission("payments:manage"))])
async def demo_payment(payload: DemoPaymentCreate, current_user: dict = Depends(get_current_user)):
    db = require_database()
    try:
        return await process_demo_payment(db, payload.model_dump(), actor=current_user)
    except PaymentDisabledError as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except PaymentConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.post("/razorpay/webhook")
async def razorpay_webhook(request: Request, x_razorpay_signature: str | None = Header(default=None)):
    db = require_database()
    raw_body = await request.body()
    try:
        return await process_razorpay_webhook_event(db, raw_body, x_razorpay_signature)
    except PaymentSignatureError as exc:
        raise HTTPException(status_code=401, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.post("/webhook")
async def webhook(request: Request, payload: PaymentWebhook, x_payment_signature: str | None = Header(default=None)):
    db = require_database()
    raw_body = await request.body()
    if not x_payment_signature or not verify_webhook_signature(raw_body, x_payment_signature):
        raise HTTPException(status_code=401, detail="Invalid webhook signature")

    try:
        transaction = await reconcile_payment(db, payload.transaction_reference, payload.status, payload.event_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    if not transaction:
        raise HTTPException(status_code=404, detail="Payment transaction not found")
    return transaction

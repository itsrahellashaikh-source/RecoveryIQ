from fastapi import APIRouter, Depends, Header, HTTPException, Request

from app.database.connection import database
from app.schemas.operations import PaymentRequestCreate, PaymentWebhook
from app.services.payment_service import create_payment_request, reconcile_payment, verify_webhook_signature
from app.core.permissions import require_permission
from app.core.security import get_current_user


router = APIRouter(prefix="/operations/payments", tags=["payments"])


def require_database():
    if database is None:
        raise HTTPException(status_code=503, detail="MongoDB is not configured")
    return database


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

from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException

from app.database import supabase_client
from app.core.permissions import require_permission
from app.core.security import get_current_user
from app.schemas.operations import CampaignRequest, CampaignStatusUpdate, CampaignUpdate, MessageTemplateRequest


router = APIRouter(prefix="/operations/campaigns", tags=["campaigns"])

_UNSET = object()
database: Any = _UNSET


def require_database():
    db = supabase_client.database if database is _UNSET else database
    if db is None:
        raise HTTPException(status_code=503, detail="Supabase is not configured")
    return db


@router.post("/templates", dependencies=[Depends(require_permission("campaigns:manage"))])
async def create_template(payload: MessageTemplateRequest):
    db = require_database()
    from datetime import datetime, timezone
    from uuid import uuid4
    document = payload.model_dump()
    document.update({"template_id": str(uuid4()), "created_at": datetime.now(timezone.utc)})
    await db.message_templates.insert_one(document)
    document.pop("_id", None)
    return document


@router.get("/templates", dependencies=[Depends(require_permission("campaigns:read"))])
async def list_templates(channel: str | None = None):
    db = require_database()
    query = {"channel": channel} if channel else {}
    items = await db.message_templates.find(query).to_list(length=None)
    for item in items:
        item.pop("_id", None)
    return items


@router.post("", dependencies=[Depends(require_permission("campaigns:manage"))])
async def create_campaign(payload: CampaignRequest, current_user: dict = Depends(get_current_user)):
    db = require_database()
    from app.services.campaign_service import create_campaign
    campaign = await create_campaign(db, payload.model_dump(mode="json"), actor=current_user)
    campaign.pop("_id", None)
    return campaign


@router.patch("/{campaign_id}", dependencies=[Depends(require_permission("campaigns:manage"))])
async def edit_campaign(campaign_id: str, payload: CampaignUpdate, current_user: dict = Depends(get_current_user)):
    db = require_database()
    from app.services.campaign_service import update_campaign
    try:
        campaign = await update_campaign(db, campaign_id, payload.model_dump(exclude_unset=True), actor=current_user)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    campaign.pop("_id", None)
    return campaign


@router.patch("/{campaign_id}/status", dependencies=[Depends(require_permission("campaigns:manage"))])
async def change_campaign_status(campaign_id: str, payload: CampaignStatusUpdate, current_user: dict = Depends(get_current_user)):
    db = require_database()
    from app.services.campaign_service import update_campaign_status
    try:
        campaign = await update_campaign_status(db, campaign_id, payload.status, actor=current_user)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    campaign.pop("_id", None)
    return campaign


@router.get("", dependencies=[Depends(require_permission("campaigns:read"))])
async def list_campaigns(status_value: str | None = None):
    db = require_database()
    query = {"status": status_value} if status_value else {}
    items = await db.digital_campaigns.find(query).sort("created_at", -1).to_list(length=None)
    for item in items:
        item.pop("_id", None)
    return items


@router.get("/{campaign_id}/messages", dependencies=[Depends(require_permission("campaigns:read"))])
async def campaign_messages(campaign_id: str):
    db = require_database()
    items = await db.message_logs.find({"campaign_id": campaign_id}).sort("created_at", -1).to_list(length=None)
    for item in items:
        item.pop("_id", None)
    return items


@router.patch("/{campaign_id}/messages/{message_id}/delivery")
async def update_delivery(campaign_id: str, message_id: str, delivery_state: str, provider_message_id: str | None = None, x_provider_signature: str | None = Header(default=None)):
    db = require_database()
    from app.services.campaign_service import update_message_delivery, verify_delivery_signature
    if not verify_delivery_signature(campaign_id, message_id, delivery_state, provider_message_id, x_provider_signature):
        raise HTTPException(status_code=401, detail="Invalid provider signature")
    try:
        message = await update_message_delivery(db, campaign_id, message_id, delivery_state, provider_message_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    if not message:
        raise HTTPException(status_code=404, detail="Message not found")
    message.pop("_id", None)
    return message


@router.post("/{campaign_id}/messages/{message_id}/retry", dependencies=[Depends(require_permission("campaigns:manage"))])
async def retry_message(campaign_id: str, message_id: str):
    db = require_database()
    from app.services.campaign_service import retry_failed_message
    try:
        message = await retry_failed_message(db, campaign_id, message_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    if not message:
        raise HTTPException(status_code=404, detail="Message not found")
    message.pop("_id", None)
    return message

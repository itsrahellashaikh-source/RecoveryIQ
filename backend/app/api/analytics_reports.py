from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Response

from app.database import supabase_client
from app.schemas.analytics import ExecutiveOverview, TerritoryResponse
from app.services.analytics_service import (
    executive_overview,
    risk_distribution,
    status_distribution,
    territory_analytics,
    recovery_performance_over_time,
    outstanding_distribution,
    promise_performance,
    payment_status_analysis,
    campaign_performance,
    dpd_bucket,
)
from app.services.report_service import build_report, csv_export
from app.services.audit_service import append_audit
from app.core.permissions import require_permission
from app.core.security import get_current_user


router = APIRouter(prefix="/analytics", tags=["analytics-reports"])

_UNSET = object()
database: Any = _UNSET


def require_database():
    db = supabase_client.database if database is _UNSET else database
    if db is None:
        raise HTTPException(status_code=503, detail="Supabase is not configured")
    return db


@router.get("/executive-overview", response_model=ExecutiveOverview, dependencies=[Depends(require_permission("analytics:read"))])
async def executive(date_from: datetime | None = None, date_to: datetime | None = None):
    if date_from and date_to and date_from > date_to:
        raise HTTPException(status_code=422, detail="date_from cannot be after date_to")
    db = require_database()
    return ExecutiveOverview(**await executive_overview(db, date_from, date_to))


@router.get("/sentiment/generic", dependencies=[Depends(require_permission("analytics:read"))])
async def generic_sentiment_analytics():
    from app.ml.registry import get_active_model
    metadata = get_active_model("generic_sentiment_logistic_regression")
    return {
        "source": "Sentiment140 generic social-media tweets",
        "borrower_sentiment_available": False,
        "model_id": metadata.get("model_id") if metadata else None,
        "metrics": metadata if metadata else None,
        "disclaimer": "Generic tweets are not borrower statements or borrower sentiment.",
    }


@router.get("/sentiment/records", dependencies=[Depends(require_permission("analytics:read"))])
async def sentiment_records():
    db = require_database()
    items = await db.sentiment_records.find({}).limit(150).to_list(length=150)
    for item in items:
        item.pop("_id", None)
    return {"items": items, "total": len(items)}


@router.get("/risk-distribution", dependencies=[Depends(require_permission("analytics:read"))])
async def analytics_risk():
    db = require_database()
    return await risk_distribution(db)


@router.get("/status-distribution", dependencies=[Depends(require_permission("analytics:read"))])
async def analytics_status():
    db = require_database()
    return await status_distribution(db)


@router.get("/recovery-over-time", dependencies=[Depends(require_permission("analytics:read"))])
async def recovery_over_time(date_from: datetime | None = None, date_to: datetime | None = None, period: str = "monthly"):
    db = require_database()
    if date_from and date_to and date_from > date_to:
        raise HTTPException(status_code=422, detail="date_from cannot be after date_to")
    if period not in {"daily", "weekly", "monthly"}:
        raise HTTPException(status_code=422, detail="Unsupported trend period")
    return await recovery_performance_over_time(db, date_from, date_to, period)


@router.get("/outstanding-distribution", dependencies=[Depends(require_permission("analytics:read"))])
async def outstanding():
    db = require_database()
    return await outstanding_distribution(db)


@router.get("/promise-performance", dependencies=[Depends(require_permission("analytics:read"))])
async def promise_analytics():
    db = require_database()
    return await promise_performance(db)


@router.get("/payment-status", dependencies=[Depends(require_permission("analytics:read"))])
async def payment_analytics():
    db = require_database()
    return await payment_status_analysis(db)


@router.get("/campaign-performance", dependencies=[Depends(require_permission("analytics:read"))])
async def campaign_analytics():
    db = require_database()
    return await campaign_performance(db)


@router.get("/dpd-distribution", dependencies=[Depends(require_permission("analytics:read"))])
async def dpd_distribution():
    db = require_database()
    cases = await db.recovery_cases.find({}).to_list(length=None)
    buckets = {}
    for case in cases:
        name = dpd_bucket(case.get("days_past_due", 0))
        buckets.setdefault(name, {"name": name, "count": 0, "outstanding_amount": 0, "recovered_amount": 0})
        buckets[name]["count"] += 1
        buckets[name]["outstanding_amount"] += int(case.get("outstanding_amount", 0) or 0)
        buckets[name]["recovered_amount"] += int(case.get("recovered_amount", 0) or 0)
    return list(buckets.values())


@router.get("/territory/{territory_type}", response_model=TerritoryResponse, dependencies=[Depends(require_permission("analytics:read"))])
async def territory(territory_type: str):
    db = require_database()
    try:
        return TerritoryResponse(**await territory_analytics(db, territory_type))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.post("/reports/{report_type}", dependencies=[Depends(require_permission("reports:read"))])
async def generate_report(report_type: str, date_from: datetime | None = None, date_to: datetime | None = None, current_user: dict = Depends(get_current_user)):
    if date_from and date_to and date_from > date_to:
        raise HTTPException(status_code=422, detail="date_from cannot be after date_to")
    db = require_database()
    try:
        report = await build_report(db, report_type, date_from, date_to)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    await append_audit(db, actor=current_user, action="Report Generated", entity="reports", entity_id=report_type, change_summary={"record_count": report["record_count"]}, correlation_id=None)
    return report


async def _export_report_response(report_type: str, date_from: datetime | None, date_to: datetime | None, current_user: dict) -> Response:
    if date_from and date_to and date_from > date_to:
        raise HTTPException(status_code=422, detail="date_from cannot be after date_to")
    db = require_database()
    try:
        report = await build_report(db, report_type, date_from, date_to)
        csv_text, media_type = csv_export(report)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    await append_audit(db, actor=current_user, action="Report Exported", entity="reports", entity_id=report_type, change_summary={"record_count": report["record_count"], "format": "csv"}, correlation_id=None)
    return Response(content=csv_text, media_type=media_type, headers={"Content-Disposition": f'attachment; filename="{report_type}-report.csv"'})


@router.post("/reports/{report_type}/export", dependencies=[Depends(require_permission("reports:export"))])
async def export_report(report_type: str, date_from: datetime | None = None, date_to: datetime | None = None, current_user: dict = Depends(get_current_user)):
    return await _export_report_response(report_type, date_from, date_to, current_user)


@router.get("/reports/{report_type}/export", dependencies=[Depends(require_permission("reports:export"))])
async def download_report_export(report_type: str, date_from: datetime | None = None, date_to: datetime | None = None, current_user: dict = Depends(get_current_user)):
    return await _export_report_response(report_type, date_from, date_to, current_user)

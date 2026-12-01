from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from app.database import supabase_client
from app.schemas.case_management import (
    AgentAssignmentRequest,
    LifecycleEvent,
    PaginatedCases,
    RiskAssessmentResponse,
    StatusUpdateRequest,
    StrategyResponse,
)
from app.services.case_service import (
    assign_case,
    build_case_filter,
    list_cases,
    reassess_case,
    ranked_cases,
    update_case_status,
)
from app.services.risk_service import assess_risk, recommend_strategy
from app.core.permissions import require_permission
from app.core.security import get_current_user
from app.core.access import ensure_case_access, require_role_permission, authenticated_agent_id


router = APIRouter(prefix="/case-management", tags=["case-management"])

_UNSET = object()
database: Any = _UNSET


def require_database():
    db = supabase_client.database if database is _UNSET else database
    if db is None:
        raise HTTPException(status_code=503, detail="Supabase is not configured")
    return db


@router.get("/cases", response_model=PaginatedCases, dependencies=[Depends(require_permission("cases:read"))])
async def search_cases(
    search: str | None = None,
    dpd_min: int | None = Query(default=None, ge=0),
    dpd_max: int | None = Query(default=None, ge=0),
    risk_level: str | None = None,
    recovery_status: str | None = None,
    city: str | None = None,
    assigned_agent_id: str | None = None,
    current_user: dict = Depends(get_current_user),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    sort_by: str = Query(default="days_past_due"),
    sort_direction: str = Query(default="desc", pattern="^(asc|desc)$"),
):
    db = require_database()
    require_role_permission(current_user, "cases:read")
    if current_user.get("role") == "Field Agent":
        assigned_agent_id = authenticated_agent_id(current_user)
    allowed = {"account_id", "borrower_id", "days_past_due", "outstanding_amount", "recovery_status", "assigned_agent_id", "city", "created_at", "risk_score"}
    if sort_by not in allowed:
        raise HTTPException(status_code=422, detail="Invalid sort field")
    if dpd_min is not None and dpd_max is not None and dpd_min > dpd_max:
        raise HTTPException(status_code=422, detail="dpd_min cannot exceed dpd_max")

    db_sort_by = "risk_assessment.score" if sort_by == "risk_score" else sort_by
    query = build_case_filter(search, dpd_min, dpd_max, risk_level, recovery_status, city, assigned_agent_id)
    result = await list_cases(db, query, page, page_size, db_sort_by, sort_direction)
    return PaginatedCases(**result)


@router.get("/cases/{account_id}/detail")
async def complete_case_detail(account_id: str, current_user: dict = Depends(get_current_user)):
    db = require_database()
    case = await ensure_case_access(db, current_user, account_id)
    case.pop("_id", None)
    lifecycle = await db.case_lifecycle.find({"account_id": account_id}).sort("timestamp", -1).to_list(length=None)
    case["lifecycle"] = lifecycle
    return case


@router.patch("/cases/{account_id}/status")
async def change_status(account_id: str, payload: StatusUpdateRequest, current_user: dict = Depends(get_current_user)):
    db = require_database()
    permission = "cases:update_own" if current_user.get("role") == "Field Agent" else "cases:manage"
    await ensure_case_access(db, current_user, account_id, permission)
    if current_user.get("role") == "Field Agent" and payload.recovery_status not in {"Overdue", "Promise to Pay", "Partially Recovered"}:
        raise HTTPException(status_code=403, detail="Field agents cannot set this case state")
    try:
        case = await update_case_status(db, account_id, payload.recovery_status, payload.reason, current_user)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    if not case:
        raise HTTPException(status_code=404, detail="Recovery case not found")
    case.pop("_id", None)
    return case


@router.patch("/cases/{account_id}/assignment", dependencies=[Depends(require_permission("agents:manage"))])
async def change_assignment(account_id: str, payload: AgentAssignmentRequest, current_user: dict = Depends(get_current_user)):
    db = require_database()
    await ensure_case_access(db, current_user, account_id, "agents:manage")
    try:
        case = await assign_case(db, account_id, payload.assigned_agent_id, payload.reason, current_user)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    if not case:
        raise HTTPException(status_code=404, detail="Recovery case not found")
    case.pop("_id", None)
    return case


@router.get("/cases/{account_id}/lifecycle", response_model=list[LifecycleEvent])
async def case_lifecycle(account_id: str, current_user: dict = Depends(get_current_user)):
    db = require_database()
    await ensure_case_access(db, current_user, account_id)
    events = await db.case_lifecycle.find({"account_id": account_id}).sort("timestamp", -1).to_list(length=None)
    return [LifecycleEvent(**event) for event in events]


@router.post("/cases/{account_id}/reassess", response_model=RiskAssessmentResponse)
async def reassess(account_id: str, current_user: dict = Depends(get_current_user)):
    db = require_database()
    await ensure_case_access(db, current_user, account_id, "cases:manage")
    assessment = await reassess_case(db, account_id, current_user)
    if not assessment:
        raise HTTPException(status_code=404, detail="Recovery case not found")
    return RiskAssessmentResponse(**assessment)


@router.get("/cases/{account_id}/risk", response_model=RiskAssessmentResponse)
async def get_risk(account_id: str, current_user: dict = Depends(get_current_user)):
    db = require_database()
    case = await ensure_case_access(db, current_user, account_id)
    assessment = case.get("risk_assessment") or assess_risk(case)
    return RiskAssessmentResponse(**assessment)


@router.get("/cases/{account_id}/strategy", response_model=StrategyResponse)
async def recovery_strategy(account_id: str, current_user: dict = Depends(get_current_user)):
    db = require_database()
    case = await ensure_case_access(db, current_user, account_id)
    assessment = case.get("risk_assessment") or assess_risk(case)
    strategy = recommend_strategy(case, assessment)
    return StrategyResponse(**strategy)


@router.get("/priority-ranking")
async def priority_ranking(limit: int = Query(default=20, ge=1, le=100), current_user: dict = Depends(get_current_user)):
    db = require_database()
    require_role_permission(current_user, "cases:read")
    cases = await ranked_cases(db, limit)
    if current_user.get("role") == "Field Agent":
        agent_id = authenticated_agent_id(current_user)
        cases = [case for case in cases if case.get("assigned_agent_id") == agent_id]
    for case in cases:
        case.pop("_id", None)
    return cases

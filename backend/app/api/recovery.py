from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query

from app.database.connection import database
from app.schemas.responses import AgentResponse, ImportSummary, KPIResponse, RecoveryCaseResponse
from app.services.ingestion_service import import_overdue_recovery_csv
from app.core.permissions import require_permission
from app.core.security import get_current_user
from app.core.access import authenticated_agent_id, ensure_case_access, require_role_permission

router = APIRouter()


def require_database():
    if database is None:
        raise HTTPException(status_code=503, detail="MongoDB is not configured")
    return database


def serialize_case(case: dict) -> RecoveryCaseResponse:
    assessment = case.get("risk_assessment") or {}
    last_payment = case.get("last_payment_date")
    return RecoveryCaseResponse(
        account_id=case["account_id"], borrower_id=case["borrower_id"],
        loan_amount=case["loan_amount"], outstanding_amount=case["outstanding_amount"],
        emi_amount=case["emi_amount"], missed_emi_count=case["missed_emi_count"],
        days_past_due=case["days_past_due"],
        last_payment_date=last_payment.isoformat() if hasattr(last_payment, "isoformat") else last_payment,
        repayment_history=case["repayment_history"], previous_promises=case["previous_promises"],
        broken_promises=case["broken_promises"], city=case["city"], state=case["state"],
        pincode=case["pincode"], recovery_status=case["recovery_status"],
        recovered_amount=case["recovered_amount"], assigned_agent_id=case.get("assigned_agent_id"),
        preferred_contact_channel=case["preferred_contact_channel"], record_type=case["record_type"],
        risk_score=assessment.get("score"), risk_category=assessment.get("category"),
    )


@router.get("/cases", response_model=list[RecoveryCaseResponse], dependencies=[Depends(require_permission("cases:read"))])
async def get_cases(current_user: dict = Depends(get_current_user)):
    db = require_database()
    query = {}
    if current_user.get("role") == "Field Agent":
        query["assigned_agent_id"] = authenticated_agent_id(current_user)
    cases = await db.recovery_cases.find(query).sort("account_id", 1).to_list(length=None)
    return [serialize_case(case) for case in cases]


@router.get("/cases/{case_id}", response_model=RecoveryCaseResponse)
async def get_case(case_id: str, current_user: dict = Depends(get_current_user)):
    db = require_database()
    case = await ensure_case_access(db, current_user, case_id)
    return serialize_case(case)


@router.get("/kpi", response_model=KPIResponse, dependencies=[Depends(require_permission("analytics:read"))])
async def get_kpi():
    db = require_database()
    pipeline = [{"$group": {
        "_id": None,
        "total_loan": {"$sum": "$loan_amount"},
        "outstanding_portfolio": {"$sum": "$outstanding_amount"},
        "verified_recovered": {"$sum": "$recovered_amount"},
        "avg_days_past_due": {"$avg": "$days_past_due"},
        "high_risk_accounts": {"$sum": {"$cond": [{"$in": ["$risk_assessment.category", ["High", "Critical"]]}, 1, 0]}},
        "resolved_count": {"$sum": {"$cond": [{"$eq": ["$recovery_status", "Resolved"]}, 1, 0]}},
        "escalated_count": {"$sum": {"$cond": [{"$eq": ["$recovery_status", "Escalated"]}, 1, 0]}},
        "partially_recovered_count": {"$sum": {"$cond": [{"$eq": ["$recovery_status", "Partially Recovered"]}, 1, 0]}},
        "promise_to_pay_count": {"$sum": {"$cond": [{"$eq": ["$recovery_status", "Promise to Pay"]}, 1, 0]}},
        "overdue_count": {"$sum": {"$cond": [{"$eq": ["$recovery_status", "Overdue"]}, 1, 0]}},
        "total_overdue_accounts": {"$sum": {"$cond": [{"$ne": ["$recovery_status", "Resolved"]}, 1, 0]}},
    }}]
    results = await db.recovery_cases.aggregate(pipeline).to_list(length=1)
    totals = results[0] if results else {}
    total_loan = totals.get("total_loan", 0)
    recovered = totals.get("verified_recovered", 0)
    return KPIResponse(
        total_overdue_accounts=totals.get("total_overdue_accounts", 0),
        outstanding_portfolio=totals.get("outstanding_portfolio", 0),
        verified_recovered=recovered,
        recovery_rate=(recovered / total_loan * 100) if total_loan else 0,
        high_risk_accounts=totals.get("high_risk_accounts", 0),
        avg_days_past_due=round(totals.get("avg_days_past_due", 0)),
        resolved_count=totals.get("resolved_count", 0),
        escalated_count=totals.get("escalated_count", 0),
        partially_recovered_count=totals.get("partially_recovered_count", 0),
        promise_to_pay_count=totals.get("promise_to_pay_count", 0),
        overdue_count=totals.get("overdue_count", 0),
    )


@router.get("/agents", response_model=list[AgentResponse], dependencies=[Depends(require_permission("agents:read"))])
async def get_agents(current_user: dict = Depends(get_current_user)):
    db = require_database()
    if current_user.get("role") == "Field Agent":
        agent_id = authenticated_agent_id(current_user)
        agents = await db.agents.find({"agent_id": agent_id}).sort("agent_id", 1).to_list(length=1)
    else:
        agents = await db.agents.find({}).sort("agent_id", 1).to_list(length=None)
    return [AgentResponse(
        agent_id=a["agent_id"], name=a["name"], email=a.get("email", ""),
        phone=a.get("phone", ""), territory=a.get("territory", ""),
        assigned_cases=a.get("assigned_cases", []), status=a["status"],
        experience_years=a.get("experience_years", 0), performance_score=a.get("performance_score", 0),
        availability=a.get("availability"), branch=a.get("branch"), joining_date=a.get("joining_date"),
    ) for a in agents]


@router.post("/import/recovery", response_model=ImportSummary, dependencies=[Depends(require_permission("settings:manage"))])
async def import_recovery(path: str | None = Query(default=None)):
    db = require_database()
    default_path = Path(__file__).resolve().parents[3] / "Datasets" / "synthetic_overdue_recovery_150.csv"
    csv_path = Path(path).resolve() if path else default_path
    if not csv_path.is_file():
        raise HTTPException(status_code=404, detail="Recovery CSV file not found")
    summary = await import_overdue_recovery_csv(db, csv_path)
    return ImportSummary(**summary)

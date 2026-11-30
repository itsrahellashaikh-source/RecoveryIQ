from datetime import date

from pydantic import BaseModel


class RecoveryCaseResponse(BaseModel):
    account_id: str
    borrower_id: str
    loan_amount: int
    outstanding_amount: int
    emi_amount: int
    missed_emi_count: int
    days_past_due: int
    last_payment_date: str | None
    repayment_history: str
    previous_promises: int
    broken_promises: int
    city: str
    state: str
    pincode: str
    recovery_status: str
    recovered_amount: int
    assigned_agent_id: str | None
    preferred_contact_channel: str
    record_type: str
    risk_score: int | None = None
    risk_category: str | None = None


class AgentResponse(BaseModel):
    agent_id: str
    name: str
    email: str
    phone: str
    territory: str
    assigned_cases: list[str]
    status: str
    experience_years: int
    performance_score: int
    availability: str | None = None
    branch: str | None = None
    joining_date: date | None = None


class KPIResponse(BaseModel):
    total_overdue_accounts: int
    outstanding_portfolio: int
    verified_recovered: int
    recovery_rate: float
    high_risk_accounts: int
    avg_days_past_due: int
    resolved_count: int
    escalated_count: int
    partially_recovered_count: int
    promise_to_pay_count: int
    overdue_count: int


class ImportSummary(BaseModel):
    batch_id: str
    dataset_name: str
    source_row_count: int
    inserted_count: int
    duplicate_count: int
    rejected_count: int

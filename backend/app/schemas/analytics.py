from datetime import datetime

from pydantic import BaseModel, Field


class DateRange(BaseModel):
    date_from: datetime | None = None
    date_to: datetime | None = None


class SourceMetadata(BaseModel):
    source: str
    synthetic_records: bool
    record_count: int


class ExecutiveOverview(BaseModel):
    total_recovery_cases: int
    total_outstanding_amount: int
    total_recovered_amount: int
    recovery_rate: float | None
    recovery_status: dict[str, int]
    risk_category: dict[str, int]
    dpd_distribution: dict[str, int]
    high_priority_cases: int
    promise_to_pay_status: dict[str, int]
    agent_workload: dict[str, int]
    pending_payment_requests: int
    campaign_delivery_status: dict[str, int]
    metadata: dict


class AnalyticsBucket(BaseModel):
    name: str
    count: int
    outstanding_amount: int = 0
    recovered_amount: int = 0


class TerritoryResponse(BaseModel):
    territory_type: str
    items: list[dict]
    location_available: bool


class ReportResponse(BaseModel):
    report_type: str
    record_count: int
    totals: dict
    records: list[dict]
    generated_at: datetime

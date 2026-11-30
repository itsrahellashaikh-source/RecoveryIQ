from datetime import datetime

from pydantic import BaseModel, Field


VALID_RECOVERY_STATUSES = (
    "Resolved",
    "Escalated",
    "Partially Recovered",
    "Overdue",
    "Promise to Pay",
)


class StatusUpdateRequest(BaseModel):
    recovery_status: str
    reason: str = Field(min_length=3, max_length=500)


class AgentAssignmentRequest(BaseModel):
    assigned_agent_id: str = Field(min_length=1, max_length=32)
    reason: str = Field(min_length=3, max_length=500)


class RiskFactor(BaseModel):
    factor: str
    value: str
    impact: str
    points: int


class RiskAssessmentResponse(BaseModel):
    account_id: str
    score: int
    category: str
    priority_score: int
    engine_version: str
    factors: list[RiskFactor]
    explanation: str
    assessed_at: datetime


class StrategyResponse(BaseModel):
    account_id: str
    recommended_strategy: str
    reason: str
    risk_score: int
    risk_category: str
    risk_factors: list[RiskFactor]


class LifecycleEvent(BaseModel):
    event_id: str
    account_id: str
    event_type: str
    previous_value: str | None = None
    new_value: str | None = None
    reason: str
    timestamp: datetime


class PaginatedCases(BaseModel):
    items: list[dict]
    total: int
    page: int
    page_size: int
    pages: int

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class StrictDocument(BaseModel):
    model_config = ConfigDict(extra="forbid")


class LoanApplicationRow(StrictDocument):
    application_id: str
    application_date: str
    age: int = Field(ge=0)
    annual_income: int = Field(ge=0)
    employment_years: int = Field(ge=0)
    home_ownership: str
    purpose: str
    loan_amount: int = Field(ge=0)
    term_months: int = Field(gt=0)
    credit_score: int = Field(ge=300, le=850)
    dti_pct: float = Field(ge=0)
    decision: str
    interest_rate: float | None = Field(default=None, ge=0)
    monthly_payment: float | None = Field(default=None, ge=0)
    loan_status: str | None = None
    record_type: str
    index: float | None = None

    @field_validator("application_id", "application_date", "home_ownership", "purpose", "decision", "record_type")
    @classmethod
    def required_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be blank")
        return value


class CreditRiskRow(StrictDocument):
    Age: int = Field(alias="Age", ge=0)
    Income: float | None = Field(default=None, alias="Income", ge=0)
    LoanAmount: float = Field(alias="LoanAmount", ge=0)
    CreditScore: float | None = Field(default=None, alias="CreditScore", ge=300, le=850)
    YearsExperience: int = Field(alias="YearsExperience", ge=0)
    Gender: str = Field(alias="Gender")
    Education: str | None = Field(default=None, alias="Education")
    City: str = Field(alias="City")
    EmploymentType: str = Field(alias="EmploymentType")
    LoanApproved: int = Field(alias="LoanApproved")

    @field_validator("LoanApproved")
    @classmethod
    def approved_is_binary(cls, value: int) -> int:
        if value not in (0, 1):
            raise ValueError("must be 0 or 1")
        return value


class SentimentRow(StrictDocument):
    sentiment: int
    tweet_id: str
    date: str
    query: str
    user: str
    text: str

    @field_validator("sentiment")
    @classmethod
    def sentiment_label(cls, value: int) -> int:
        if value not in (0, 4):
            raise ValueError("must be 0 (negative) or 4 (positive)")
        return value


class RecoveryRow(StrictDocument):
    account_id: str
    borrower_id: str
    loan_amount: int = Field(ge=0)
    outstanding_amount: int = Field(ge=0)
    emi_amount: int = Field(ge=0)
    missed_emi_count: int = Field(ge=0)
    days_past_due: int = Field(ge=0)
    last_payment_date: str | None = None
    repayment_history: str
    previous_promises: int = Field(ge=0)
    broken_promises: int = Field(ge=0)
    city: str
    state: str
    pincode: str
    recovery_status: str
    recovered_amount: int = Field(ge=0)
    assigned_agent_id: str
    preferred_contact_channel: str
    record_type: str

    @field_validator("account_id", "borrower_id", "city", "state", "recovery_status", "record_type")
    @classmethod
    def required_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be blank")
        return value

    @field_validator("broken_promises")
    @classmethod
    def validate_broken_count(cls, value: int) -> int:
        return value


class RejectedRow(BaseModel):
    row_number: int
    identifier: str | None = None
    errors: list[str]


class QualityReport(BaseModel):
    source_rows: int
    valid_rows: int
    invalid_rows: int
    missing_value_counts: dict[str, int]
    duplicate_identifier_count: int


class ImportPreview(BaseModel):
    dataset_name: str
    collection_name: str
    source_rows: int
    accepted_rows: int
    rejected_rows: int
    duplicate_ids: int
    quality_report: QualityReport
    sample_rejected_rows: list[RejectedRow]


class ImportResult(BaseModel):
    batch_id: str
    dataset_name: str
    collection_name: str
    source_rows: int
    inserted_count: int
    duplicate_count: int
    rejected_count: int
    quality_report: QualityReport
    rejected_rows: list[RejectedRow]
    status: str
    created_at: datetime

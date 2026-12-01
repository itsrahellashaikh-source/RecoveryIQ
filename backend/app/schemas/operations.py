from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, Field, ConfigDict, field_validator


class UTCModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class AgentProfileRequest(UTCModel):
    agent_id: str = Field(min_length=1, max_length=32)
    name: str = Field(min_length=2, max_length=120)
    email: str
    phone: str
    territory: str
    status: str = "Active"
    availability: str = "Available"
    experience_years: int = Field(ge=0)
    performance_score: int = Field(ge=0, le=100)


class AgentProfileUpdate(UTCModel):
    name: str | None = None
    email: str | None = None
    phone: str | None = None
    territory: str | None = None
    status: str | None = None
    availability: str | None = None
    experience_years: int | None = Field(default=None, ge=0)
    performance_score: int | None = Field(default=None, ge=0, le=100)


class FieldTaskRequest(UTCModel):
    account_id: str
    agent_id: str
    task_type: str = "Field Visit"
    scheduled_at: datetime
    instructions: str | None = None


class FieldVisitCheckIn(UTCModel):
    task_id: str
    account_id: str
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    notes: str | None = None


class FieldVisitCheckOut(UTCModel):
    outcome: str
    notes: str | None = None
    failed_reason: str | None = None
    follow_up_action: str | None = None


class OfflineVisitSync(UTCModel):
    operation_id: str = Field(min_length=1, max_length=128)
    event_type: str
    payload: dict


class BorrowerProfileRequest(UTCModel):
    borrower_id: str
    preferred_language: str = "English"
    contact_phone_masked: str | None = None
    contact_email_masked: str | None = None


class BorrowerNoteRequest(UTCModel):
    borrower_id: str
    account_id: str
    language: Literal["English", "Hindi", "Marathi"] = "English"
    category: str = "Other"
    non_payment_reason: str | None = None
    original_statement: str = Field(min_length=1)
    translated_statement: str | None = None
    promised_payment_date: datetime | None = None
    follow_up_reminder_at: datetime | None = None
    follow_up_date: datetime | None = None
    priority: Literal["Low", "Medium", "High", "Critical"] = "Medium"
    status: Literal["Open", "In Progress", "Resolved", "Archived"] = "Open"
    remarks: str | None = Field(default=None, max_length=2000)
    recording: dict | None = None


class BorrowerNoteUpdate(UTCModel):
    language: Literal["English", "Hindi", "Marathi"] | None = None
    category: str | None = None
    non_payment_reason: str | None = None
    original_statement: str | None = Field(default=None, min_length=1)
    translated_statement: str | None = None
    promised_payment_date: datetime | None = None
    follow_up_reminder_at: datetime | None = None
    follow_up_date: datetime | None = None
    priority: Literal["Low", "Medium", "High", "Critical"] | None = None
    status: Literal["Open", "In Progress", "Resolved", "Archived"] | None = None
    remarks: str | None = Field(default=None, max_length=2000)


class BorrowerFollowUpRequest(UTCModel):
    account_id: str
    borrower_id: str
    note_id: str | None = None
    follow_up_date: datetime
    follow_up_type: str = "Phone Call"
    assigned_agent_id: str | None = None
    priority: Literal["Low", "Medium", "High", "Critical"] = "Medium"
    remarks: str | None = Field(default=None, max_length=2000)


class BorrowerFollowUpUpdate(UTCModel):
    status: Literal["Pending", "Completed", "Overdue", "Cancelled"]


class PromiseRequest(UTCModel):
    account_id: str
    borrower_id: str
    promised_amount: float = Field(gt=0)
    promised_date: datetime
    source: str
    agent_id: str | None = None
    notes: str | None = None


class EscalationRequest(UTCModel):
    account_id: str
    reason: str = Field(min_length=3)
    escalated_to_role: str
    level: int = Field(ge=1, le=3)


class PaymentRequestCreate(UTCModel):
    account_id: str
    borrower_id: str
    amount: float = Field(gt=0)
    currency: str = "INR"
    idempotency_key: str = Field(min_length=1, max_length=128)


class PaymentTransactionUpdate(UTCModel):
    transaction_reference: str
    status: str
    provider_event_id: str | None = None


class PaymentWebhook(UTCModel):
    event_id: str
    transaction_reference: str
    status: str


class CampaignRequest(UTCModel):
    name: str = Field(min_length=1, max_length=120)
    channel: str
    template_id: str
    template_body: str | None = Field(default=None, max_length=4000)
    target_account_ids: list[str]
    scheduled_at: datetime
    description: str | None = Field(default=None, max_length=300)

    @field_validator("name")
    @classmethod
    def campaign_name_is_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Campaign name cannot be blank.")
        return value.strip()

    @field_validator("scheduled_at")
    @classmethod
    def schedule_must_be_future(cls, value: datetime) -> datetime:
        normalized = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
        if normalized <= datetime.now(timezone.utc):
            raise ValueError("Campaign schedule must be in the future.")
        return value


class CampaignUpdate(UTCModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=300)
    scheduled_at: datetime | None = None

    @field_validator("name")
    @classmethod
    def optional_campaign_name_is_not_blank(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            raise ValueError("Campaign name cannot be blank.")
        return value.strip() if value is not None else None

    @field_validator("scheduled_at")
    @classmethod
    def optional_schedule_must_be_future(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return None
        normalized = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
        if normalized <= datetime.now(timezone.utc):
            raise ValueError("Campaign schedule must be in the future.")
        return value


class CampaignStatusUpdate(UTCModel):
    status: Literal["Scheduled", "Paused", "Cancelled"]


class MessageTemplateRequest(UTCModel):
    name: str
    channel: str
    body: str = Field(min_length=1)


class AuditQuery(UTCModel):
    entity_id: str | None = None
    action: str | None = None



class RazorpayOrderCreate(UTCModel):
    account_id: str = Field(min_length=1, max_length=64)
    payment_option: Literal["emi", "full_outstanding", "custom"] = "emi"
    custom_amount: float | None = Field(default=None, gt=0)
    currency: Literal["INR"] = "INR"
    idempotency_key: str = Field(min_length=1, max_length=128)


class RazorpayPaymentVerify(UTCModel):
    razorpay_order_id: str = Field(min_length=1, max_length=128)
    razorpay_payment_id: str = Field(min_length=1, max_length=128)
    razorpay_signature: str = Field(min_length=1, max_length=256)


class RazorpayPaymentFailure(UTCModel):
    razorpay_order_id: str = Field(min_length=1, max_length=128)
    status: Literal["Failed", "Cancelled"] = "Failed"
    reason: str | None = Field(default=None, max_length=500)
    razorpay_payment_id: str | None = Field(default=None, max_length=128)


class RazorpayPaymentLinkCreate(UTCModel):
    account_id: str = Field(min_length=1, max_length=64)
    payment_option: Literal["emi", "full_outstanding", "custom"] = "emi"
    custom_amount: float | None = Field(default=None, gt=0)
    currency: Literal["INR"] = "INR"
    idempotency_key: str = Field(min_length=1, max_length=128)
    customer_name: str | None = Field(default=None, max_length=120)
    customer_email: str | None = Field(default=None, max_length=255)
    customer_contact: str | None = Field(default=None, max_length=32)


class DemoPaymentCreate(UTCModel):
    account_id: str = Field(min_length=1, max_length=64)
    payment_option: Literal["emi", "full_outstanding", "custom"] = "emi"
    custom_amount: float | None = Field(default=None, gt=0)
    currency: Literal["INR"] = "INR"
    idempotency_key: str = Field(min_length=1, max_length=128)
    outcome: Literal["Successful", "Failed", "Cancelled"]
    reason: str | None = Field(default=None, max_length=500)

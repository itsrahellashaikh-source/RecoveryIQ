from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class MongoDocument(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class UTCDocument(MongoDocument):
    created_at: datetime
    updated_at: datetime | None = None


class UserDocument(UTCDocument):
    user_id: str
    name: str
    email: str
    role: str
    agent_id: str | None = None
    is_active: bool = True
    institution: dict
    account_status: str = "active"
    password_hash: str


class SessionDocument(MongoDocument):
    token: str
    user_id: str
    expires_at: datetime
    created_at: datetime


class RiskAssessmentDocument(MongoDocument):
    score: int = Field(ge=0, le=100)
    category: str
    engine_version: str
    explanation: str


class RecoveryCaseDocument(UTCDocument):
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
    assigned_agent_id: str | None = None
    preferred_contact_channel: str
    record_type: str
    provenance: str
    import_batch_id: str
    risk_assessment: RiskAssessmentDocument


class DatasetImportDocument(MongoDocument):
    batch_id: str
    dataset_name: str
    source_row_count: int = Field(ge=0)
    inserted_count: int = Field(ge=0)
    duplicate_count: int = Field(ge=0)
    rejected_count: int = Field(ge=0)
    status: str
    created_at: datetime


class AuditLogDocument(MongoDocument):
    audit_id: str
    actor_id: str | None
    actor_role: str
    action: str
    entity: str
    entity_id: str
    timestamp: datetime
    correlation_id: str | None
    change_summary: dict


class BorrowerDocument(UTCDocument):
    borrower_id: str
    preferred_language: str
    contact_phone_masked: str | None = None
    contact_email_masked: str | None = None


class BorrowerNoteDocument(MongoDocument):
    note_id: str
    borrower_id: str
    account_id: str
    language: str
    category: str
    original_statement: str
    translated_statement: str | None = None
    promised_payment_date: datetime | None = None
    created_at: datetime


class PromiseDocument(MongoDocument):
    promise_id: str
    account_id: str
    borrower_id: str
    promised_amount: float = Field(gt=0)
    promised_date: datetime
    status: str
    source: str
    agent_id: str | None = None
    notes: str | None = None
    created_at: datetime
    updated_at: datetime


class PaymentRequestDocument(MongoDocument):
    payment_request_id: str
    account_id: str
    borrower_id: str
    amount: float = Field(gt=0)
    currency: str
    idempotency_key: str
    provider_reference: str
    status: str
    is_simulated: bool
    created_at: datetime
    updated_at: datetime


class PaymentTransactionDocument(MongoDocument):
    transaction_id: str
    account_id: str
    borrower_id: str
    payment_request_id: str
    transaction_reference: str
    amount: float = Field(gt=0)
    currency: str
    status: str
    verified: bool
    is_simulated: bool
    provider_event_id: str | None = None
    created_at: datetime
    updated_at: datetime


class DigitalCampaignDocument(MongoDocument):
    campaign_id: str
    name: str
    channel: str
    template_id: str
    target_account_ids: list[str]
    eligible_account_ids: list[str]
    scheduled_at: datetime
    status: str
    created_at: datetime


class MessageLogDocument(MongoDocument):
    message_id: str
    campaign_id: str
    account_id: str
    channel: str
    delivery_state: str
    provider_message_id: str | None = None
    created_at: datetime

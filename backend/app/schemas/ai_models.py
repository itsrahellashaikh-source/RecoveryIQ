from pydantic import BaseModel, Field


class SentimentRequest(BaseModel):
    text: str = Field(min_length=1, max_length=5000)


class SentimentResponse(BaseModel):
    label: str
    confidence: float
    probability_negative: float
    probability_positive: float
    disclaimer: str


class NLPRequest(BaseModel):
    text: str = Field(min_length=1, max_length=10000)


class ModelStatusResponse(BaseModel):
    model_type: str
    status: str
    active_model_id: str | None
    trained_at: str | None = None
    metrics_available: bool = False


class RecoveryPredictionRequest(BaseModel):
    account_id: str
    days_past_due: int = Field(ge=0)
    missed_emi_count: int = Field(ge=0)
    loan_amount: int = Field(gt=0)
    outstanding_amount: int = Field(ge=0)
    broken_promises: int = Field(ge=0)
    previous_promises: int = Field(ge=0)
    repayment_history: str


class RecoveryPredictionResponse(BaseModel):
    account_id: str
    prediction_type: str
    model_status: str
    rule_based_assessment: dict

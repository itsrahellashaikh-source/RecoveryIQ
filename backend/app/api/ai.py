from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from app.database import supabase_client
from app.ml.nlp import classify_borrower_note
from app.ml.registry import get_active_model, load_registry, model_health
from app.ml.sentiment import load_sentiment_model, predict_generic_sentiment
from app.schemas.ai_models import NLPRequest, RecoveryPredictionRequest, RecoveryPredictionResponse, SentimentRequest, SentimentResponse
from app.services.risk_service import assess_risk, recommend_strategy
from app.core.permissions import require_permission
from app.core.access import ensure_case_access
from app.core.security import get_current_user


router = APIRouter(prefix="/ai", tags=["ai-nlp"])

_UNSET = object()
database: Any = _UNSET


def require_database():
    db = supabase_client.database if database is _UNSET else database
    if db is None:
        raise HTTPException(status_code=503, detail="Supabase is not configured")
    return db


@router.post("/sentiment/predict", response_model=SentimentResponse, dependencies=[Depends(require_permission("analytics:read"))])
async def sentiment_predict(payload: SentimentRequest):
    metadata = get_active_model("generic_sentiment_logistic_regression")
    if not metadata:
        raise HTTPException(status_code=503, detail="Generic sentiment model not trained")
    model = load_sentiment_model(metadata["artifact_path"])
    return SentimentResponse(**predict_generic_sentiment(model, payload.text))


@router.post("/nlp/analyze", dependencies=[Depends(require_permission("borrower_notes:read"))])
async def analyze_note(payload: NLPRequest):
    return classify_borrower_note(payload.text)


@router.post("/risk/predict", response_model=RecoveryPredictionResponse, dependencies=[Depends(require_permission("cases:read"))])
async def recovery_predict(payload: RecoveryPredictionRequest):
    case = payload.model_dump()
    assessment = assess_risk(case)
    return RecoveryPredictionResponse(
        account_id=payload.account_id,
        prediction_type="rule_based_only",
        model_status="not_trained_no_verified_recovery_outcome_label",
        rule_based_assessment=assessment,
    )


@router.get("/risk/priority/{account_id}", dependencies=[Depends(require_permission("cases:read"))])
async def recovery_priority(account_id: str, current_user: dict = Depends(get_current_user)):
    db = require_database()
    case = await ensure_case_access(db, current_user, account_id)
    assessment = assess_risk(case)
    strategy = recommend_strategy(case, assessment)
    return {"account_id": account_id, "assessment": assessment, "strategy": strategy}


@router.post("/agents/recommend", dependencies=[Depends(require_permission("agents:read"))])
async def agent_recommend(account_id: str, current_user: dict = Depends(get_current_user)):
    db = require_database()
    case = await ensure_case_access(db, current_user, account_id)

    from app.services.agent_service import recommend_agent
    recommendation = await recommend_agent(db, case)
    return recommendation


@router.get("/models/status", dependencies=[Depends(require_permission("analytics:read"))])
async def model_status():
    return {
        "generic_sentiment_logistic_regression": model_health("generic_sentiment_logistic_regression"),
        "recovery_risk_classifier": {"status": "not_available", "reason": "No valid, independent verified recovery outcome label exists in the supplied datasets"},
    }


@router.get("/models/metrics", dependencies=[Depends(require_permission("analytics:read"))])
async def model_metrics():
    registry = load_registry()
    active = registry.get("active_models", {})
    models = []
    for model_type, model_id in active.items():
        metadata = next((item for item in registry.get("models", []) if item.get("model_id") == model_id), None)
        if metadata:
            models.append(metadata)
    return {"models": models}

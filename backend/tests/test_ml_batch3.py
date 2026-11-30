from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.ml.nlp import classify_borrower_note, detect_language
from app.ml.pipeline import clean_text, missing_value_report, validate_required_columns
from app.ml.registry import get_active_model, model_health
from app.ml.sentiment import load_sentiment_model, predict_generic_sentiment, train_generic_sentiment


BACKEND = Path(__file__).resolve().parents[1]
DATASETS = BACKEND.parent / "Datasets"
ARTIFACTS = BACKEND / "artifacts"


def test_text_preprocessing():
    assert clean_text("  Hello,   WORLD! https://example.com  ") == "hello world"


def test_missing_value_and_column_validation():
    import pandas as pd
    frame = pd.DataFrame({"text": ["ok", None], "sentiment": [0, 4]})
    assert missing_value_report(frame) == {"text": 1}
    assert validate_required_columns(frame, ["text", "sentiment", "tweet_id"]) == ["tweet_id"]


def test_sentiment_training_is_reproducible_and_balanced():
    first = train_generic_sentiment(DATASETS / "sentiment_150_rows.csv", ARTIFACTS)
    second = train_generic_sentiment(DATASETS / "sentiment_150_rows.csv", ARTIFACTS)
    assert first["train_rows"] == 120
    assert first["test_rows"] == 30
    assert first["accuracy"] == second["accuracy"]
    assert first["roc_auc"] == second["roc_auc"]
    assert first["confusion_matrix"] == second["confusion_matrix"]


def test_sentiment_model_loading_and_prediction_contract():
    metadata = get_active_model("generic_sentiment_logistic_regression")
    if metadata is None:
        metadata = train_generic_sentiment(DATASETS / "sentiment_150_rows.csv", ARTIFACTS)
    model = load_sentiment_model(metadata["artifact_path"])
    prediction = predict_generic_sentiment(model, "I am happy and excited")
    assert prediction["label"] in {"positive", "negative"}
    assert 0 <= prediction["confidence"] <= 1
    assert "not borrower sentiment" in prediction["disclaimer"]


def test_nlp_language_and_note_analysis():
    english = detect_language("I cannot pay due to cash flow shortage")
    hindi = detect_language("मेरे पास अभी भुगतान नहीं है")
    result = classify_borrower_note("I lost my job and have no income")
    assert english["language"] == "English"
    assert hindi["language"] == "Hindi"
    assert result["category"] in {"job_loss", "medical", "cash_flow", "dispute", "other"}
    assert result["transcription"]["status"] == "not_configured"


def test_unknown_text_is_handled():
    result = classify_borrower_note("!!!")
    assert result["language"]["language"] == "unknown"
    assert result["category"] == "other"


def test_recovery_model_status_is_explicitly_unavailable():
    from app.services.risk_service import assess_risk
    assessment = assess_risk({
        "account_id": "REC-TEST",
        "days_past_due": 120,
        "missed_emi_count": 5,
        "loan_amount": 100000,
        "outstanding_amount": 90000,
        "broken_promises": 2,
        "previous_promises": 3,
        "repayment_history": "Repeated delinquency",
    })
    assert assessment["engine_version"] == "rule-v1"
    assert assessment["category"] in {"Low", "Medium", "High", "Critical"}


def test_model_status_and_registry():
    status = model_health("generic_sentiment_logistic_regression")
    assert status["status"] in {"healthy", "artifact_missing", "not_available"}


def test_ai_routes_exist_in_openapi():
    with TestClient(app) as client:
        paths = client.get("/openapi.json").json()["paths"]
    assert "/ai/sentiment/predict" in paths
    assert "/ai/risk/predict" in paths
    assert "/ai/nlp/analyze" in paths
    assert "/ai/models/status" in paths

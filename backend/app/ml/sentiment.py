import json
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

import joblib
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, confusion_matrix, precision_recall_fscore_support, roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline

from app.ml.pipeline import clean_text, missing_value_report, validate_required_columns


RANDOM_SEED = 42


def train_generic_sentiment(csv_path: str | Path, artifact_dir: str | Path) -> dict:
    path = Path(csv_path)
    artifact_path = Path(artifact_dir)
    artifact_path.mkdir(parents=True, exist_ok=True)

    frame = pd.read_csv(path)
    missing_columns = validate_required_columns(frame, ["sentiment", "text"])
    if missing_columns:
        raise ValueError(f"Missing required sentiment columns: {missing_columns}")

    clean = frame[["sentiment", "text"]].dropna().copy()
    clean["text_clean"] = clean["text"].map(clean_text)
    clean = clean[clean["text_clean"] != ""]

    if set(clean["sentiment"].unique()) - {0, 4}:
        raise ValueError("Sentiment140 labels must be 0 or 4")
    binary_labels = (clean["sentiment"] == 4).astype(int)
    class_counts = binary_labels.value_counts().to_dict()

    x_train, x_test, y_train, y_test = train_test_split(
        clean["text_clean"], binary_labels, test_size=0.2, random_state=RANDOM_SEED, stratify=binary_labels
    )

    model = Pipeline([
        ("tfidf", TfidfVectorizer(ngram_range=(1, 2), min_df=1, max_features=5000, sublinear_tf=True)),
        ("classifier", LogisticRegression(max_iter=1000, random_state=RANDOM_SEED, class_weight="balanced")),
    ])
    model.fit(x_train, y_train)

    predictions = model.predict(x_test)
    probabilities = model.predict_proba(x_test)[:, 1]
    report = classification_report(y_test, predictions, output_dict=True, zero_division=0)
    matrix = confusion_matrix(y_test, predictions).tolist()
    precision, recall, f1, support = precision_recall_fscore_support(y_test, predictions, average=None, labels=[0, 1])

    model_id = f"generic-sentiment-logistic-v1-{uuid4()}"
    artifact_file = artifact_path / f"{model_id}.joblib"
    joblib.dump(model, artifact_file)

    metrics = {
        "model_id": model_id,
        "model_type": "generic_sentiment_logistic_regression",
        "dataset": "sentiment_150_rows.csv",
        "dataset_provenance": "Generic Sentiment140 social-media tweets; not borrower sentiment",
        "label_mapping": {"0": "negative", "4": "positive"},
        "random_seed": RANDOM_SEED,
        "train_rows": int(len(x_train)),
        "test_rows": int(len(x_test)),
        "class_counts": {str(key): int(value) for key, value in class_counts.items()},
        "missing_values": missing_value_report(frame[["sentiment", "text"]]),
        "accuracy": float(report["accuracy"]),
        "macro_precision": float(report["macro avg"]["precision"]),
        "macro_recall": float(report["macro avg"]["recall"]),
        "macro_f1": float(report["macro avg"]["f1-score"]),
        "roc_auc": float(roc_auc_score(y_test, probabilities)),
        "confusion_matrix": matrix,
        "class_metrics": {
            "negative": {"precision": float(precision[0]), "recall": float(recall[0]), "f1": float(f1[0]), "support": int(support[0])},
            "positive": {"precision": float(precision[1]), "recall": float(recall[1]), "f1": float(f1[1]), "support": int(support[1])},
        },
        "artifact_path": str(artifact_file),
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }

    metadata_path = artifact_path / f"{model_id}.json"
    metadata_path.write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    return metrics


def load_sentiment_model(artifact_path: str | Path):
    path = Path(artifact_path)
    if not path.is_file():
        raise FileNotFoundError(path)
    return joblib.load(path)


def predict_generic_sentiment(model, text: str) -> dict:
    clean = clean_text(text)
    if not clean:
        return {"label": "unknown", "confidence": 0.0, "probability_negative": 0.0, "probability_positive": 0.0, "disclaimer": "Generic social-media sentiment model; not borrower sentiment"}

    probability_positive = float(model.predict_proba([clean])[0][1])
    probability_negative = 1.0 - probability_positive
    label = "positive" if probability_positive >= 0.5 else "negative"
    confidence = max(probability_positive, probability_negative)
    return {
        "label": label,
        "confidence": confidence,
        "probability_negative": probability_negative,
        "probability_positive": probability_positive,
        "disclaimer": "Generic social-media sentiment model; not borrower sentiment",
    }

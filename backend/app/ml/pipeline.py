import re
from typing import Iterable

import pandas as pd


MISSING_STRINGS = {"", "na", "n/a", "null", "none", "unknown"}


def clean_text(text: str) -> str:
    if not isinstance(text, str):
        return ""
    text = text.lower()
    text = re.sub(r"https?://\S+|www\.\S+", " ", text)
    text = re.sub(r"[^a-z0-9\s]+", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def missing_value_report(frame: pd.DataFrame) -> dict[str, int]:
    return {column: int(count) for column, count in frame.isna().sum().items() if int(count) > 0}


def validate_required_columns(frame: pd.DataFrame, required: Iterable[str]) -> list[str]:
    missing = set(required) - set(frame.columns)
    return sorted(missing)


def numeric_missing_summary(frame: pd.DataFrame) -> dict:
    numeric = frame.select_dtypes(include="number")
    return {
        "columns": numeric.columns.tolist(),
        "missing_values": missing_value_report(numeric),
        "means": {column: float(value) for column, value in numeric.mean(numeric_only=True).items()},
    }

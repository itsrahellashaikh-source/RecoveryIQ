import csv
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Type
from uuid import uuid4

from pydantic import BaseModel, ValidationError

from app.schemas.dataset_models import (
    CreditRiskRow,
    ImportPreview,
    ImportResult,
    LoanApplicationRow,
    QualityReport,
    RecoveryRow,
    RejectedRow,
    SentimentRow,
)


DATASET_FILES = {
    "loan_applications": ("loan_applications_150_rows.csv", "loan_applications", LoanApplicationRow),
    "credit_risk": ("credit_risk_150_rows.csv", "credit_risk_records", CreditRiskRow),
    "sentiment": ("sentiment_150_rows.csv", "sentiment_records", SentimentRow),
    "recovery": ("synthetic_overdue_recovery_150.csv", "recovery_cases", RecoveryRow),
}

IDENTIFIER_FIELDS = {
    "loan_applications": "application_id",
    "credit_risk": None,
    "sentiment": "tweet_id",
    "recovery": "account_id",
}


def _workspace_path(csv_path: str | Path | None, filename: str) -> Path:
    if csv_path:
        return Path(csv_path).resolve()
    return Path(__file__).resolve().parents[3] / "Datasets" / filename


def _identifier(row: dict, dataset_key: str) -> str | None:
    field = IDENTIFIER_FIELDS[dataset_key]
    if not field:
        return None
    value = row.get(field)
    return str(value).strip() if value is not None and str(value).strip() else None


def _missing_counts(rows: list[dict]) -> dict[str, int]:
    counts: dict[str, int] = {}
    if not rows:
        return counts
    for field in rows[0]:
        count = sum(1 for row in rows if row.get(field) is None or str(row.get(field)).strip() == "")
        if count:
            counts[field] = count
    return counts


def _normalize_row(dataset_key: str, row: dict) -> dict:
    normalized = dict(row)
    for field, value in list(normalized.items()):
        if value == "" or value is None:
            normalized[field] = None
        elif isinstance(value, str):
            normalized[field] = value.strip()

    if dataset_key == "recovery":
        if normalized.get("pincode") is not None:
            normalized["pincode"] = str(normalized["pincode"])
        if normalized.get("assigned_agent_id") in (None, ""):
            normalized["assigned_agent_id"] = ""
    if dataset_key == "loan_applications":
        for field in ("interest_rate", "monthly_payment"):
            if normalized.get(field) not in (None, ""):
                normalized[field] = float(normalized[field])
    if dataset_key == "credit_risk":
        for field in ("Income", "CreditScore"):
            if normalized.get(field) not in (None, ""):
                normalized[field] = float(normalized[field])
    return normalized


def _validate(dataset_key: str, model: Type[BaseModel], rows: list[dict]) -> tuple[list[dict], list[RejectedRow], dict[str, int], int]:
    accepted: list[dict] = []
    rejected: list[RejectedRow] = []
    identifier_field = IDENTIFIER_FIELDS[dataset_key]
    seen: set[str] = set()
    duplicate_ids = 0

    for row_number, raw_row in enumerate(rows, start=2):
        row = _normalize_row(dataset_key, raw_row)
        identifier = _identifier(row, dataset_key)
        errors: list[str] = []

        if identifier_field and not identifier:
            errors.append(f"missing required identifier: {identifier_field}")

        if identifier_field and identifier in seen:
            duplicate_ids += 1
            errors.append(f"duplicate identifier: {identifier_field}={identifier}")
        elif identifier:
            seen.add(identifier)

        if dataset_key == "recovery":
            previous = row.get("previous_promises")
            broken = row.get("broken_promises")
            try:
                previous_int = int(previous) if previous not in (None, "") else -1
                broken_int = int(broken) if broken not in (None, "") else -1
                if previous_int >= 0 and broken_int >= 0 and broken_int > previous_int:
                    errors.append("broken_promises cannot exceed previous_promises")
            except (TypeError, ValueError):
                pass

        try:
            parsed = model.model_validate(row)
            document = parsed.model_dump(by_alias=True)
        except ValidationError as exc:
            for error in exc.errors():
                location = ".".join(str(item) for item in error["loc"])
                errors.append(f"{location}: {error['msg']}")
            document = None

        if errors:
            rejected.append(RejectedRow(row_number=row_number, identifier=identifier, errors=errors))
        elif document is not None:
            accepted.append(document)

    return accepted, rejected, _missing_counts(rows), duplicate_ids


def preview_dataset(dataset_key: str, csv_path: str | Path | None = None) -> ImportPreview:
    if dataset_key not in DATASET_FILES:
        raise KeyError(f"Unknown dataset: {dataset_key}")

    filename, collection_name, model = DATASET_FILES[dataset_key]
    path = _workspace_path(csv_path, filename)
    if not path.is_file():
        raise FileNotFoundError(path)

    with path.open("r", encoding="utf-8", newline="") as source:
        rows = list(csv.DictReader(source))

    accepted, rejected, missing_counts, duplicate_ids = _validate(dataset_key, model, rows)
    quality = QualityReport(
        source_rows=len(rows),
        valid_rows=len(accepted),
        invalid_rows=len(rejected),
        missing_value_counts=missing_counts,
        duplicate_identifier_count=duplicate_ids,
    )
    return ImportPreview(
        dataset_name=filename,
        collection_name=collection_name,
        source_rows=len(rows),
        accepted_rows=len(accepted),
        rejected_rows=len(rejected),
        duplicate_ids=duplicate_ids,
        quality_report=quality,
        sample_rejected_rows=rejected[:20],
    )


def _source_hash(dataset_key: str, document: dict) -> str:
    payload = json.dumps(document, sort_keys=True, default=str).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


async def import_dataset(db, dataset_key: str, csv_path: str | Path | None = None, batch_id: str | None = None) -> ImportResult:
    if dataset_key not in DATASET_FILES:
        raise KeyError(f"Unknown dataset: {dataset_key}")

    filename, collection_name, model = DATASET_FILES[dataset_key]
    path = _workspace_path(csv_path, filename)
    if not path.is_file():
        raise FileNotFoundError(path)

    resolved_batch_id = batch_id or str(uuid4())
    if db is not None:
        existing = await db.dataset_imports.find_one({"batch_id": resolved_batch_id})
        if existing:
            quality = existing.get("quality_report") or {
                "source_rows": existing.get("source_rows", 0),
                "valid_rows": existing.get("inserted_count", 0),
                "invalid_rows": existing.get("rejected_count", 0),
                "missing_value_counts": existing.get("missing_value_counts", {}),
                "duplicate_identifier_count": existing.get("duplicate_count", 0),
            }
            return ImportResult(
                batch_id=resolved_batch_id,
                dataset_name=existing.get("dataset_name", filename),
                collection_name=existing.get("collection_name", collection_name),
                source_rows=existing.get("source_rows", 0),
                inserted_count=existing.get("inserted_count", 0),
                duplicate_count=existing.get("duplicate_count", 0),
                rejected_count=existing.get("rejected_count", 0),
                quality_report=QualityReport.model_validate(quality),
                rejected_rows=[RejectedRow.model_validate(item) for item in existing.get("rejected_rows", [])],
                status="already_imported",
                created_at=existing.get("created_at", datetime.now(timezone.utc)),
            )

    with path.open("r", encoding="utf-8", newline="") as source:
        rows = list(csv.DictReader(source))

    accepted, rejected, missing_counts, duplicate_ids = _validate(dataset_key, model, rows)
    quality = QualityReport(
        source_rows=len(rows),
        valid_rows=len(accepted),
        invalid_rows=len(rejected),
        missing_value_counts=missing_counts,
        duplicate_identifier_count=duplicate_ids,
    )

    inserted = 0
    duplicates = duplicate_ids
    now = datetime.now(timezone.utc)

    if db is not None:
        collection = getattr(db, collection_name)
        for document in accepted:
            document["provenance"] = {
                "source": filename,
                "record_type": document.get("record_type", "ORIGINAL" if dataset_key != "recovery" else "SYNTHETIC_DEMO"),
                "dataset": dataset_key,
            }
            document["batch_id"] = resolved_batch_id
            document["source_row_type"] = "synthetic" if dataset_key in ("recovery",) or str(document.get("record_type", "")).lower() == "synthetic" else "original"
            document["imported_at"] = now
            document["source_hash"] = _source_hash(dataset_key, document)

            identifier_field = IDENTIFIER_FIELDS[dataset_key]
            query = {identifier_field: document[identifier_field]} if identifier_field else {"source_hash": document["source_hash"]}
            existing_record = await collection.find_one(query)
            if existing_record:
                duplicates += 1
                continue

            try:
                await collection.update_one(query, {"$set": document, "$setOnInsert": {"created_at": now}}, upsert=True)
                inserted += 1
            except Exception:
                duplicates += 1

    else:
        inserted = len(accepted)

    if db is not None:
        import_document = {
            "batch_id": resolved_batch_id,
            "dataset_name": filename,
            "collection_name": collection_name,
            "source_rows": len(rows),
            "inserted_count": inserted,
            "duplicate_count": duplicates,
            "rejected_count": len(rejected),
            "quality_report": quality.model_dump(),
            "rejected_rows": [item.model_dump() for item in rejected],
            "status": "completed",
            "created_at": now,
        }
        await db.dataset_imports.update_one({"batch_id": resolved_batch_id}, {"$set": import_document}, upsert=True)

    return ImportResult(
        batch_id=resolved_batch_id,
        dataset_name=filename,
        collection_name=collection_name,
        source_rows=len(rows),
        inserted_count=inserted,
        duplicate_count=duplicates,
        rejected_count=len(rejected),
        quality_report=quality,
        rejected_rows=rejected,
        status="completed",
        created_at=now,
    )

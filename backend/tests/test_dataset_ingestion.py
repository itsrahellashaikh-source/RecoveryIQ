import asyncio
import csv
import tempfile
from pathlib import Path

from app.services.dataset_ingestion import import_dataset, preview_dataset


class MockCollection:
    def __init__(self):
        self.documents = {}
        self.updates = []

    async def find_one(self, query):
        if "batch_id" in query:
            return self.documents.get(query["batch_id"])
        for document in self.documents.values():
            if all(document.get(key) == value for key, value in query.items()):
                return document
        return None

    async def update_one(self, query, update, upsert=False):
        self.updates.append((query, update, upsert))
        key = next(iter(query.values()), len(self.documents))
        document = dict(self.documents.get(key, {}))
        document.update(update.get("$set", {}))
        document.update(update.get("$setOnInsert", {}))
        self.documents[key] = document
        return SimpleUpdateResult(upserted_id=key if upsert else None)


class SimpleUpdateResult:
    def __init__(self, upserted_id=None):
        self.upserted_id = upserted_id


class MockDatabase:
    def __init__(self):
        self.dataset_imports = MockCollection()
        self.loan_applications = MockCollection()
        self.credit_risk_records = MockCollection()
        self.sentiment_records = MockCollection()
        self.recovery_cases = MockCollection()


def write_temp_csv(fieldnames, rows):
    handle = tempfile.NamedTemporaryFile(mode="w", newline="", suffix=".csv", delete=False, encoding="utf-8")
    with handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)
    return Path(handle.name)


def test_all_dataset_previews_match_expected_source_counts():
    loan = preview_dataset("loan_applications")
    credit = preview_dataset("credit_risk")
    sentiment = preview_dataset("sentiment")
    recovery = preview_dataset("recovery")

    assert (loan.source_rows, loan.collection_name) == (150, "loan_applications")
    assert (credit.source_rows, credit.collection_name) == (150, "credit_risk_records")
    assert (sentiment.source_rows, sentiment.collection_name) == (150, "sentiment_records")
    assert (recovery.source_rows, recovery.collection_name) == (150, "recovery_cases")


def test_invalid_row_and_missing_value_preview():
    path = write_temp_csv(
        ["application_id", "application_date", "age", "annual_income", "employment_years",
         "home_ownership", "purpose", "loan_amount", "term_months", "credit_score", "dti_pct",
         "decision", "interest_rate", "monthly_payment", "loan_status", "record_type"],
        [{
            "application_id": "", "application_date": "", "age": "not-an-integer",
            "annual_income": "", "employment_years": "", "home_ownership": "", "purpose": "",
            "loan_amount": "", "term_months": "", "credit_score": "", "dti_pct": "",
            "decision": "", "interest_rate": "", "monthly_payment": "", "loan_status": "",
            "record_type": "",
        }],
    )
    preview = preview_dataset("loan_applications", path)

    assert preview.rejected_rows == 1
    assert preview.accepted_rows == 0
    assert preview.quality_report.invalid_rows == 1
    assert preview.sample_rejected_rows


def test_duplicate_identifier_preview():
    path = write_temp_csv(
        ["sentiment", "tweet_id", "date", "query", "user", "text"],
        [
            {"sentiment": "0", "tweet_id": "duplicate", "date": "Tue", "query": "NO_QUERY", "user": "one", "text": "bad"},
            {"sentiment": "4", "tweet_id": "duplicate", "date": "Wed", "query": "NO_QUERY", "user": "two", "text": "good"},
        ],
    )
    preview = preview_dataset("sentiment", path)

    assert preview.duplicate_ids == 1
    assert preview.rejected_rows == 1


def test_recovery_broken_promise_cross_field_validation():
    path = write_temp_csv(
        ["account_id", "borrower_id", "loan_amount", "outstanding_amount", "emi_amount",
         "missed_emi_count", "days_past_due", "last_payment_date", "repayment_history",
         "previous_promises", "broken_promises", "city", "state", "pincode", "recovery_status",
         "recovered_amount", "assigned_agent_id", "preferred_contact_channel", "record_type"],
        [{
            "account_id": "REC-TEST", "borrower_id": "BOR-TEST", "loan_amount": "100000",
            "outstanding_amount": "50000", "emi_amount": "5000", "missed_emi_count": "2",
            "days_past_due": "40", "last_payment_date": "2026-11-01",
            "repayment_history": "Regular payments; recent delay", "previous_promises": "1",
            "broken_promises": "2", "city": "Delhi", "state": "Delhi", "pincode": "110001",
            "recovery_status": "Overdue", "recovered_amount": "0", "assigned_agent_id": "AGENT-001",
            "preferred_contact_channel": "SMS", "record_type": "SYNTHETIC_DEMO",
        }],
    )
    preview = preview_dataset("recovery", path)

    assert preview.rejected_rows == 1
    assert "broken_promises cannot exceed previous_promises" in preview.sample_rejected_rows[0].errors


def test_sentiment_import_with_mock_database_preserves_provenance():
    db = MockDatabase()
    path = write_temp_csv(
        ["sentiment", "tweet_id", "date", "query", "user", "text"],
        [{"sentiment": "4", "tweet_id": "T-1", "date": "Tue", "query": "NO_QUERY", "user": "demo", "text": "good day"}],
    )
    result = asyncio.run(import_dataset(db, "sentiment", path, "batch-test"))

    assert result.inserted_count == 1
    assert result.quality_report.valid_rows == 1
    document = list(db.sentiment_records.documents.values())[0]
    assert document["provenance"]["dataset"] == "sentiment"
    assert document["source_row_type"] == "original"


def test_repeated_batch_import_is_idempotent():
    db = MockDatabase()
    path = write_temp_csv(
        ["sentiment", "tweet_id", "date", "query", "user", "text"],
        [{"sentiment": "0", "tweet_id": "T-2", "date": "Tue", "query": "NO_QUERY", "user": "demo", "text": "bad day"}],
    )

    first = asyncio.run(import_dataset(db, "sentiment", path, "batch-repeat"))
    second = asyncio.run(import_dataset(db, "sentiment", path, "batch-repeat"))

    assert first.status == "completed"
    assert second.status == "already_imported"
    assert len(db.sentiment_records.documents) == 1


def test_provenance_and_primary_recovery_collection():
    recovery = preview_dataset("recovery")
    loan = preview_dataset("loan_applications")

    assert recovery.collection_name == "recovery_cases"
    assert loan.collection_name == "loan_applications"
    assert recovery.accepted_rows == 150

import asyncio

from fastapi.testclient import TestClient

from app.main import app
from app.services.analytics_service import executive_overview, territory_analytics, recovery_performance_over_time
from app.services.report_service import build_report, csv_export


class MockCursor:
    def __init__(self, documents):
        self.documents = list(documents)

    def sort(self, *args):
        return self

    def skip(self, value):
        self.documents = self.documents[value:]
        return self

    def limit(self, value):
        self.documents = self.documents[:value]
        return self

    async def to_list(self, length=None):
        return self.documents[:length] if length is not None else self.documents


class MockCollection:
    def __init__(self, documents=None):
        self.documents = list(documents or [])

    async def count_documents(self, query):
        return len(self.documents)

    def find(self, query=None):
        query = query or {}
        documents = []
        for document in self.documents:
            matches = True
            for key, value in query.items():
                if key not in document:
                    matches = False
                elif isinstance(value, dict) and "$gte" in value:
                    continue
                elif document.get(key) != value:
                    matches = False
            if matches:
                documents.append(dict(document))
        return MockCursor(documents)

    async def find_one(self, query):
        for document in self.documents:
            if all(document.get(key) == value for key, value in query.items()):
                return dict(document)
        return None

    async def update_one(self, query, update, upsert=False):
        for index, document in enumerate(self.documents):
            if all(document.get(key) == value for key, value in query.items()):
                self.documents[index].update(update.get("$set", {}))
                return
        if upsert:
            document = dict(update.get("$set", {}))
            document.update(update.get("$setOnInsert", {}))
            self.documents.append(document)

    async def insert_one(self, document):
        self.documents.append(dict(document))


class MockDatabase:
    def __init__(self, empty=False):
        self.recovery_cases = MockCollection([] if empty else [
            {"account_id": "REC-1", "borrower_id": "BOR-1", "loan_amount": 100000, "outstanding_amount": 80000, "recovered_amount": 20000, "days_past_due": 120, "recovery_status": "Escalated", "risk_assessment": {"category": "Critical"}, "city": "Delhi", "state": "Delhi", "pincode": "110001", "assigned_agent_id": "AGENT-1", "record_type": "SYNTHETIC_DEMO", "last_payment_date": "2026-11-01", "created_at": "2026-11-01"},
            {"account_id": "REC-2", "borrower_id": "BOR-2", "loan_amount": 50000, "outstanding_amount": 10000, "recovered_amount": 40000, "days_past_due": 10, "recovery_status": "Resolved", "risk_assessment": {"category": "Low"}, "city": "Mumbai", "state": "Maharashtra", "pincode": "400001", "assigned_agent_id": None, "record_type": "SYNTHETIC_DEMO", "last_payment_date": "2026-11-20", "created_at": "2026-11-20"},
        ])
        self.promises_to_pay = MockCollection([] if empty else [{"promise_id": "P-1", "account_id": "REC-1", "promised_amount": 30000, "promised_date": "2026-12-01", "status": "Pending", "source": "Demo"}])
        self.agents = MockCollection([] if empty else [{"agent_id": "AGENT-1", "name": "Agent One", "territory": "Delhi", "performance_score": 85}])
        self.payment_requests = MockCollection([] if empty else [{"payment_request_id": "REQ-1", "status": "Pending", "amount": 10000}])
        self.payment_transactions = MockCollection([] if empty else [{"transaction_reference": "REF-1", "account_id": "REC-1", "amount": 20000, "status": "Successful", "verified": True}])
        self.message_logs = MockCollection([] if empty else [{"campaign_id": "C-1", "delivery_state": "delivered"}])
        self.digital_campaigns = MockCollection([] if empty else [{"campaign_id": "C-1", "name": "Reminder", "channel": "SMS", "status": "Scheduled", "eligible_account_ids": ["REC-1"]}])
        self.audit_logs = MockCollection()
        self.system_settings = MockCollection()


def test_executive_overview_calculates_from_records():
    overview = asyncio.run(executive_overview(MockDatabase()))
    assert overview["total_recovery_cases"] == 2
    assert overview["total_outstanding_amount"] == 90000
    assert overview["total_recovered_amount"] == 60000
    assert overview["recovery_status"] == {"Escalated": 1, "Resolved": 1}
    assert overview["metadata"]["synthetic_demo"] is True


def test_executive_overview_empty_database():
    overview = asyncio.run(executive_overview(MockDatabase(empty=True)))
    assert overview["total_recovery_cases"] == 0
    assert overview["total_outstanding_amount"] == 0
    assert overview["recovery_rate"] is None
    assert overview["metadata"]["record_count"] == 0


def test_invalid_date_range_is_rejected():
    from datetime import datetime
    from app.services.analytics_service import validate_date_range
    try:
        validate_date_range(datetime(2026, 12, 1), datetime(2026, 11, 1))
        assert False
    except ValueError:
        assert True


def test_recovery_over_time_is_collection_derived():
    trend = asyncio.run(recovery_performance_over_time(MockDatabase()))
    assert trend == [
        {"name": "2026-11", "count": 2, "recovered_amount": 60000, "outstanding_amount": 90000}
    ]


def test_territory_grouping_and_unassigned_cases():
    result = asyncio.run(territory_analytics(MockDatabase(), "city"))
    delhi = next(item for item in result["items"] if item["name"] == "Delhi")
    assert delhi["count"] == 1
    assert delhi["assigned_cases"] == 1
    mumbai = next(item for item in result["items"] if item["name"] == "Mumbai")
    assert mumbai["unassigned"] == 1


def test_invalid_territory_type_rejected():
    try:
        asyncio.run(territory_analytics(MockDatabase(), "gps"))
        assert False
    except ValueError:
        assert True


def test_recovery_report_totals_and_csv_escape():
    report = asyncio.run(build_report(MockDatabase(), "recovery"))
    assert report["record_count"] == 2
    assert report["totals"]["outstanding_amount"] == 90000
    csv_text, media_type = csv_export(report)
    assert "account_id" in csv_text
    assert "REC-1" in csv_text
    assert media_type == "text/csv"


def test_empty_report_has_csv_header_only_or_safe_empty_row():
    report = asyncio.run(build_report(MockDatabase(empty=True), "recovery"))
    csv_text, _ = csv_export(report)
    assert "account_id" in csv_text


def test_generic_sentiment_is_separated_from_borrower_sentiment():
    from app.core.security import get_current_user
    app.dependency_overrides[get_current_user] = lambda: {"user_id": "EXEC-1", "role": "Executive"}
    try:
        with TestClient(app) as client:
            response = client.get("/analytics/sentiment/generic")
    finally:
        app.dependency_overrides.clear()
    assert response.status_code == 200
    body = response.json()
    assert body["source"] == "Sentiment140 generic social-media tweets"
    assert body["borrower_sentiment_available"] is False


def test_permission_mapping_for_analytics_and_reports():
    from app.core.permissions import ROLE_PERMISSIONS
    assert "analytics:read" in ROLE_PERMISSIONS["Executive"]
    assert "reports:export" in ROLE_PERMISSIONS["Level-1 Manager"]
    assert "analytics:read" not in ROLE_PERMISSIONS["unknown" ] if "unknown" in ROLE_PERMISSIONS else True


def test_analytics_routes_exist_in_openapi():
    with TestClient(app) as client:
        paths = client.get("/openapi.json").json()["paths"]
    assert "/analytics/executive-overview" in paths
    assert "/analytics/recovery-over-time" in paths
    assert "/analytics/territory/{territory_type}" in paths
    assert "/analytics/reports/{report_type}" in paths

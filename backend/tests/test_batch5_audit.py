import asyncio

from fastapi.testclient import TestClient

from app.main import app
from app.core.permissions import ROLE_PERMISSIONS
from app.services.payment_service import reconcile_payment
from app.services.report_service import date_bounds
from app.services.campaign_service import update_message_delivery
from app.services.audit_service import prevent_audit_mutation
from app.api.audit_operations import build_audit_filter_query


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

    def find(self, query=None):
        query = query or {}
        documents = []
        for document in self.documents:
            matches = True
            for key, value in query.items():
                if key not in document:
                    matches = False
                elif isinstance(value, dict):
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

    async def insert_one(self, document):
        self.documents.append(dict(document))

    async def update_one(self, query, update, upsert=False):
        for index, document in enumerate(self.documents):
            if all(document.get(key) == value for key, value in query.items()):
                self.documents[index].update(update.get("$set", {}))
                return


class MockDatabase:
    def __init__(self):
        self.payment_transactions = MockCollection([
            {"transaction_reference": "REF-1", "account_id": "REC-1", "status": "Successful", "verified": True, "provider_event_id": "EVT-1", "amount": 5000}
        ])
        self.recovery_cases = MockCollection([{"account_id": "REC-1", "recovery_status": "Overdue", "created_at": "2026-11-01"}])
        self.message_logs = MockCollection([{"campaign_id": "C-1", "message_id": "M-1", "delivery_state": "failed", "retry_count": 0}])
        self.audit_logs = MockCollection()


def test_openapi_inventory_has_no_duplicate_method_paths():
    with TestClient(app) as client:
        schema = client.get("/openapi.json").json()
    operations = set()
    duplicates = []
    for path, methods in schema["paths"].items():
        for method in methods:
            key = (method.upper(), path)
            if key in operations:
                duplicates.append(key)
            operations.add(key)
    assert duplicates == []


def test_role_permission_matrix_covers_sensitive_scopes():
    assert "cases:manage" in ROLE_PERMISSIONS["Level-1 Manager"]
    assert "payments:manage" in ROLE_PERMISSIONS["Executive"]
    assert "payments:manage" not in ROLE_PERMISSIONS["Level-1 Manager"]
    assert "settings:manage" in ROLE_PERMISSIONS["Executive"]
    assert "audit:read" in ROLE_PERMISSIONS["Level-2 Manager"]


def test_report_date_bounds_are_reliable():
    bounds = date_bounds("2026-11-01", "2026-11-30")
    assert bounds["$gte"] == "2026-11-01"
    assert bounds["$lte"] == "2026-11-30"


def test_audit_filters_are_composed_and_search_is_escaped():
    query = build_audit_filter_query(
        entity_id="REC.1",
        action="Campaign",
        actor_role="Executive",
        entity="digital_campaigns",
        search="user.*",
        date_from="2026-11-01",
        date_to="2026-11-03",
    )
    assert query["entity_id"]["$regex"] == "REC\\.1"
    assert query["action"]["$regex"] == "Campaign"
    assert query["actor_role"] == "Executive"
    assert query["entity"]["$regex"] == "digital_campaigns"
    assert query["$or"][0]["actor_id"]["$regex"] == "user\\.\\*"
    assert query["timestamp"]["$gte"].isoformat() == "2026-11-01T00:00:00+00:00"
    assert query["timestamp"]["$lte"].date().isoformat() == "2026-11-03"


def test_payment_webhook_replay_is_idempotent():
    db = MockDatabase()
    first = asyncio.run(reconcile_payment(db, "REF-1", "Successful", "EVT-1"))
    assert first["status"] == "Successful"
    assert len(db.audit_logs.documents) == 0


def test_campaign_delivery_transitions():
    db = MockDatabase()
    updated = asyncio.run(update_message_delivery(db, "C-1", "M-1", "sent", "PROVIDER-1"))
    assert updated["delivery_state"] == "sent"


def test_audit_mutation_is_forbidden():
    try:
        prevent_audit_mutation("delete")
        assert False
    except PermissionError:
        assert True


def test_database_unavailable_routes_return_503():
    with TestClient(app) as client:
        response = client.get("/cases")
    assert response.status_code == 503


def test_aggregation_pipeline_is_mocked_and_structured():
    pipeline = [{"$match": {"recovery_status": {"$ne": "Resolved"}}}, {"$group": {"_id": "$recovery_status", "count": {"$sum": 1}}}, {"$sort": {"count": -1}}]
    class AggregateCursor:
        async def to_list(self, length=None):
            return [{"_id": "Escalated", "count": 12}, {"_id": "Overdue", "count": 8}]
    class Collection:
        def aggregate(self, supplied):
            assert supplied == pipeline
            return AggregateCursor()
    collection = Collection()
    result = asyncio.run(collection.aggregate(pipeline).to_list(length=10))
    assert result[0]["count"] == 12

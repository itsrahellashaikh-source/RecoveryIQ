import asyncio
import hashlib
import hmac
from datetime import datetime, timedelta, timezone

from app.services.agent_service import agent_workload, upsert_agent
from app.services.field_service import sync_visit_operation
from app.services.borrower_service import create_borrower_note, upsert_borrower
from app.services.promise_service import create_promise, detect_broken_promises, update_promise
from app.services.payment_service import create_payment_request, reconcile_payment, verify_webhook_signature
from app.services.campaign_service import create_campaign, update_campaign, update_campaign_status
from app.services.audit_service import append_audit, prevent_audit_mutation
from app.schemas.operations import CampaignRequest
from pydantic import ValidationError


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
        docs = []
        for doc in self.documents:
            if all(doc.get(key) == value for key, value in query.items()):
                docs.append(dict(doc))
        return MockCursor(docs)

    async def find_one(self, query):
        for doc in self.documents:
            if all(doc.get(key) == value for key, value in query.items()):
                return dict(doc)
        return None

    async def update_one(self, query, update, upsert=False):
        for index, doc in enumerate(self.documents):
            if all(doc.get(key) == value for key, value in query.items()):
                self.documents[index].update(update.get("$set", {}))
                return
        if upsert:
            new_doc = dict(update.get("$setOnInsert", {}))
            new_doc.update(update.get("$set", {}))
            for key, value in query.items():
                new_doc.setdefault(key, value)
            self.documents.append(new_doc)

    async def insert_one(self, document):
        self.documents.append(dict(document))


class MockDatabase:
    def __init__(self):
        self.agents = MockCollection()
        self.recovery_cases = MockCollection([
            {"account_id": "REC-1", "assigned_agent_id": "AGENT-1", "recovery_status": "Overdue", "days_past_due": 40, "preferred_contact_channel": "SMS", "communication_consent": True},
            {"account_id": "REC-2", "assigned_agent_id": None, "recovery_status": "Overdue", "days_past_due": 20, "preferred_contact_channel": "Email", "communication_consent": False},
        ])
        self.case_lifecycle = MockCollection()
        self.field_tasks = MockCollection([
            {"task_id": "TASK-1", "account_id": "REC-1", "agent_id": "AGENT-1", "status": "Scheduled"},
            {"task_id": "TASK-2", "account_id": "REC-1", "agent_id": "AGENT-1", "status": "Scheduled"},
        ])
        self.field_visits = MockCollection()
        self.sync_operations = MockCollection()
        self.borrowers = MockCollection()
        self.borrower_notes = MockCollection()
        self.promises_to_pay = MockCollection()
        self.escalations = MockCollection()
        self.payment_requests = MockCollection()
        self.payment_transactions = MockCollection()
        self.digital_campaigns = MockCollection()
        self.message_templates = MockCollection()
        self.message_logs = MockCollection()
        self.audit_logs = MockCollection()


def test_agent_crud_and_workload():
    db = MockDatabase()
    agent = asyncio.run(upsert_agent(db, {"agent_id": "AGENT-1", "name": "Test Agent", "email": "agent@test.demo", "phone": "123", "territory": "Delhi", "status": "Active", "availability": "Available", "experience_years": 3, "performance_score": 85}))
    workload = asyncio.run(agent_workload(db, "AGENT-1"))
    assert agent["agent_id"] == "AGENT-1"
    assert workload["assigned"] == 1
    assert workload["pending"] == 1


def test_field_offline_sync_is_idempotent():
    db = MockDatabase()
    payload = {"task_id": "TASK-1", "account_id": "REC-1", "agent_id": "AGENT-1", "latitude": 28.613, "longitude": 77.209}
    first = asyncio.run(sync_visit_operation(db, "OP-1", "field_visit_checkin", payload))
    second = asyncio.run(sync_visit_operation(db, "OP-1", "field_visit_checkin", payload))
    assert first["status"] == "applied"
    assert second["status"] == "already_applied"
    assert len(db.field_visits.documents) == 1


def test_optional_gps_is_preserved_without_inventing_coordinates():
    db = MockDatabase()
    result = asyncio.run(sync_visit_operation(db, "OP-2", "field_visit_checkin", {"task_id": "TASK-2", "account_id": "REC-1", "agent_id": "AGENT-1", "latitude": None, "longitude": None}))
    visit = db.field_visits.documents[-1]
    assert visit["check_in"]["latitude"] is None
    assert visit["check_in"]["longitude"] is None


def test_borrower_profile_and_note_persistence():
    db = MockDatabase()
    borrower = asyncio.run(upsert_borrower(db, {"borrower_id": "BOR-1", "preferred_language": "Hindi", "contact_phone_masked": "******1234", "contact_email_masked": None}))
    note = asyncio.run(create_borrower_note(db, {"borrower_id": "BOR-1", "account_id": "REC-1", "language": "Hindi", "category": "Cash flow", "original_statement": "Payment delayed", "translated_statement": None, "promised_payment_date": None}))
    assert borrower["borrower_id"] == "BOR-1"
    assert note["language"] == "Hindi"


def test_promise_creation_and_broken_detection():
    db = MockDatabase()
    now = datetime.now(timezone.utc)
    promise = asyncio.run(create_promise(db, {"account_id": "REC-1", "borrower_id": "BOR-1", "promised_amount": 5000, "promised_date": now - timedelta(days=1), "source": "Field Visit", "agent_id": "AGENT-1", "notes": None}))
    broken = asyncio.run(detect_broken_promises(db, now))
    assert promise["status"] == "Pending"
    assert promise["promise_id"] in broken
    assert db.promises_to_pay.documents[0]["status"] == "Broken"


def test_invalid_promise_status_rejected():
    db = MockDatabase()
    promise = asyncio.run(create_promise(db, {"account_id": "REC-1", "borrower_id": "BOR-1", "promised_amount": 5000, "promised_date": datetime.now(timezone.utc), "source": "Manual", "agent_id": None, "notes": None}))
    try:
        asyncio.run(update_promise(db, promise["promise_id"], "Unknown"))
        assert False
    except ValueError:
        assert True


def test_promise_cannot_be_fulfilled_without_verified_payment():
    db = MockDatabase()
    promise = asyncio.run(create_promise(db, {"account_id": "REC-1", "borrower_id": "BOR-1", "promised_amount": 5000, "promised_date": datetime.now(timezone.utc), "source": "Manual", "agent_id": None, "notes": None}))
    try:
        asyncio.run(update_promise(db, promise["promise_id"], "Fulfilled"))
        assert False
    except ValueError:
        assert True

    db.payment_transactions.documents.append({"account_id": "REC-1", "status": "Successful", "verified": True})
    fulfilled = asyncio.run(update_promise(db, promise["promise_id"], "Fulfilled"))
    assert fulfilled["status"] == "Fulfilled"


def test_payment_request_idempotency_and_pending_status():
    db = MockDatabase()
    payload = {"account_id": "REC-1", "borrower_id": "BOR-1", "amount": 5000, "currency": "INR", "idempotency_key": "PAY-KEY-1"}
    first = asyncio.run(create_payment_request(db, payload))
    second = asyncio.run(create_payment_request(db, payload))
    assert first["status"] == "Pending"
    assert second["idempotent_replay"] is True
    assert len(db.payment_requests.documents) == 1


def test_payment_transition_validation():
    db = MockDatabase()
    transaction = {"transaction_id": "TX-1", "account_id": "REC-1", "borrower_id": "BOR-1", "payment_request_id": "REQ-1", "transaction_reference": "REF-1", "amount": 5000, "currency": "INR", "status": "Pending", "verified": False, "is_simulated": True}
    db.payment_transactions.documents.append(transaction)
    successful = asyncio.run(reconcile_payment(db, "REF-1", "Successful", "EVT-1"))
    assert successful["verified"] is True
    try:
        asyncio.run(reconcile_payment(db, "REF-1", "Pending", "EVT-2"))
        assert False
    except ValueError:
        assert True


def test_webhook_signature_verification():
    secret = "test-secret"
    body = b'{"event":"payment"}'
    signature = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    assert verify_webhook_signature(body, signature, secret) is True
    assert verify_webhook_signature(body, "bad", secret) is False


def test_campaign_eligibility_and_deduplication():
    db = MockDatabase()
    campaign = asyncio.run(create_campaign(db, {"name": "SMS Test", "channel": "SMS", "template_id": "TPL-1", "target_account_ids": ["REC-1", "REC-2"], "scheduled_at": datetime.now(timezone.utc)}))
    assert campaign["eligible_account_ids"] == ["REC-1"]
    assert len(db.message_logs.documents) == 1


def test_campaign_update_and_lifecycle_are_audited():
    db = MockDatabase()
    db.digital_campaigns.documents.append({
        "campaign_id": "CAMP-1",
        "name": "Initial",
        "status": "Scheduled",
        "description": "",
    })

    updated = asyncio.run(update_campaign(db, "CAMP-1", {"name": "Updated"}))
    assert updated["name"] == "Updated"
    paused = asyncio.run(update_campaign_status(db, "CAMP-1", "Paused"))
    assert paused["status"] == "Paused"
    assert len(db.audit_logs.documents) == 2


def test_campaign_resume_restores_active_state():
    db = MockDatabase()
    db.digital_campaigns.documents.append({"campaign_id": "CAMP-ACTIVE", "status": "Active"})

    paused = asyncio.run(update_campaign_status(db, "CAMP-ACTIVE", "Paused"))
    resumed = asyncio.run(update_campaign_status(db, "CAMP-ACTIVE", "Scheduled"))
    assert paused["status"] == "Paused"
    assert resumed["status"] == "Active"


def test_campaign_lifecycle_rejects_invalid_transitions_and_edits():
    db = MockDatabase()
    db.digital_campaigns.documents.append({"campaign_id": "CAMP-2", "status": "Cancelled"})

    try:
        asyncio.run(update_campaign_status(db, "CAMP-2", "Scheduled"))
        assert False
    except ValueError:
        assert True
    try:
        asyncio.run(update_campaign(db, "CAMP-2", {"name": "Changed"}))
        assert False
    except ValueError:
        assert True


def test_campaign_request_requires_a_name_and_future_schedule():
    base = {
        "name": "Scheduled follow-up",
        "channel": "SMS",
        "template_id": "TPL-1",
        "target_account_ids": ["REC-1"],
        "scheduled_at": datetime.now(timezone.utc) + timedelta(days=1),
    }
    assert CampaignRequest(**base).name == "Scheduled follow-up"
    try:
        CampaignRequest(**{**base, "name": "  "})
        assert False
    except ValidationError:
        assert True
    try:
        CampaignRequest(**{**base, "scheduled_at": datetime.now(timezone.utc) - timedelta(days=1)})
        assert False
    except ValidationError:
        assert True


def test_campaign_delivery_update_and_failed_retry():
    db = MockDatabase()
    db.message_logs.documents.append({"message_id": "MSG-1", "campaign_id": "CAMP-1", "delivery_state": "failed", "retry_count": 0})

    from app.services.campaign_service import retry_failed_message, update_message_delivery

    updated = asyncio.run(update_message_delivery(db, "CAMP-1", "MSG-1", "sent", "PROVIDER-1"))
    assert updated["delivery_state"] == "sent"

    db.message_logs.documents[0]["delivery_state"] = "failed"
    retried = asyncio.run(retry_failed_message(db, "CAMP-1", "MSG-1"))
    assert retried["delivery_state"] == "queued"
    assert retried["retry_count"] == 1


def test_authorization_permission_mapping_exists():
    from app.core.permissions import ROLE_PERMISSIONS

    assert "audit:read" in ROLE_PERMISSIONS["Executive"]
    assert "agents:manage" not in ROLE_PERMISSIONS["Field Agent"]


def test_audit_append_only():
    db = MockDatabase()
    record = asyncio.run(append_audit(db, actor={"user_id": "USR-1", "role": "Executive"}, action="Settings Changed", entity="settings", entity_id="global", change_summary={"field": "quiet_hours"}, correlation_id="CORR-1"))
    assert record["correlation_id"] == "CORR-1"
    try:
        prevent_audit_mutation("update")
        assert False
    except PermissionError:
        assert True

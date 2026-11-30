import asyncio

from app.schemas.case_management import VALID_RECOVERY_STATUSES
from app.services.case_service import (
    build_case_filter,
    list_cases,
    ranked_cases,
    reassess_case,
    update_case_status,
    assign_case,
)
from app.services.risk_service import assess_risk, recommend_strategy, calculate_dpd


class MockCursor:
    def __init__(self, documents):
        self.documents = list(documents)
        self.sort_field = None
        self.sort_direction = 1

    def sort(self, field, direction=1):
        self.sort_field = field
        self.sort_direction = direction
        reverse = direction == -1
        self.documents.sort(key=lambda item: str(item.get(field, "")), reverse=reverse)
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
        return MockCursor(self.documents)

    async def find_one(self, query):
        for document in self.documents:
            if all(document.get(key) == value for key, value in query.items()):
                return dict(document)
        return None

    async def update_one(self, query, update, upsert=False):
        account_id = query.get("account_id")
        for index, document in enumerate(self.documents):
            if document.get("account_id") == account_id:
                self.documents[index].update(update.get("$set", {}))
                return

    async def insert_one(self, document):
        self.documents.append(dict(document))


class MockDatabase:
    def __init__(self):
        self.agents = MockCollection([{"agent_id": "AGENT-007", "status": "Active", "availability": "Available"}])
        self.recovery_cases = MockCollection([
            {
                "account_id": "REC-001", "borrower_id": "BOR-001", "loan_amount": 100000,
                "outstanding_amount": 90000, "emi_amount": 5000, "missed_emi_count": 5,
                "days_past_due": 120, "last_payment_date": "2026-08-01",
                "repayment_history": "Repeated delinquency", "previous_promises": 3,
                "broken_promises": 2, "city": "Delhi", "state": "Delhi", "pincode": "110001",
                "recovery_status": "Escalated", "recovered_amount": 0,
                "assigned_agent_id": "AGENT-001", "preferred_contact_channel": "Phone Call",
                "record_type": "SYNTHETIC_DEMO", "risk_assessment": {"score": 85, "category": "Critical", "priority_score": 100},
            },
            {
                "account_id": "REC-002", "borrower_id": "BOR-002", "loan_amount": 50000,
                "outstanding_amount": 5000, "emi_amount": 3000, "missed_emi_count": 1,
                "days_past_due": 10, "last_payment_date": "2026-11-18",
                "repayment_history": "Regular payments; recent delay", "previous_promises": 1,
                "broken_promises": 0, "city": "Mumbai", "state": "Maharashtra", "pincode": "400001",
                "recovery_status": "Overdue", "recovered_amount": 1000,
                "assigned_agent_id": "AGENT-002", "preferred_contact_channel": "SMS",
                "record_type": "SYNTHETIC_DEMO", "risk_assessment": {"score": 30, "category": "Medium", "priority_score": 30},
            },
        ])
        self.case_lifecycle = MockCollection()
        self.case_assignments = MockCollection()
        self.risk_assessments = MockCollection()
        self.audit_logs = MockCollection()


def test_build_case_filter_supports_all_filters():
    query = build_case_filter("REC", 30, 180, "High", "Escalated", "Delhi", "AGENT-001")
    assert query["$or"][0]["account_id"]["$regex"] == "REC"
    assert query["days_past_due"] == {"$gte": 30, "$lte": 180}
    assert query["risk_assessment.category"] == "High"
    assert query["city"] == "Delhi"


def test_server_side_pagination():
    db = MockDatabase()
    result = asyncio.run(list_cases(db, {}, 1, 1, "days_past_due", "desc"))
    assert result["total"] == 2
    assert result["pages"] == 2
    assert len(result["items"]) == 1


def test_valid_status_update_and_lifecycle():
    db = MockDatabase()
    updated = asyncio.run(update_case_status(db, "REC-001", "Partially Recovered", "Payment confirmed in demo workflow"))
    assert updated["recovery_status"] == "Partially Recovered"
    assert len(db.case_lifecycle.documents) == 1
    assert db.case_lifecycle.documents[0]["event_type"] == "status_update"


def test_invalid_status_update_rejected():
    db = MockDatabase()
    try:
        asyncio.run(update_case_status(db, "REC-001", "Unknown", "Invalid demo status"))
        assert False
    except ValueError:
        assert True


def test_agent_assignment_and_reassignment_history():
    db = MockDatabase()
    updated = asyncio.run(assign_case(db, "REC-001", "AGENT-007", "Manager reassignment"))
    assert updated["assigned_agent_id"] == "AGENT-007"
    assert len(db.case_assignments.documents) == 1
    assert len(db.case_lifecycle.documents) == 1


def test_risk_score_categories_and_explanation():
    critical = assess_risk({
        "account_id": "REC-X", "days_past_due": 180, "missed_emi_count": 6,
        "previous_promises": 4, "broken_promises": 3,
        "repayment_history": "Repeated delinquency", "loan_amount": 100000,
        "outstanding_amount": 90000, "last_payment_date": "2026-05-01",
    })
    assert critical["category"] == "Critical"
    assert critical["score"] <= 100
    assert critical["explanation"]
    assert critical["factors"]


def test_dpd_calculation_is_bounded():
    assert calculate_dpd("2026-11-20", "2026-11-28") == 8
    assert calculate_dpd("2026-12-01", "2026-11-28") == 0


def test_priority_ranking():
    db = MockDatabase()
    ranked = asyncio.run(ranked_cases(db, 10))
    assert ranked[0]["account_id"] == "REC-001"


def test_recovery_strategy_decisions():
    db_case = {"account_id": "REC-1", "days_past_due": 120}
    critical = assess_risk({
        "account_id": "REC-1", "days_past_due": 120, "missed_emi_count": 5,
        "previous_promises": 2, "broken_promises": 2,
        "repayment_history": "Repeated delinquency", "loan_amount": 100000,
        "outstanding_amount": 90000,
    })
    strategy = recommend_strategy(db_case, critical)
    assert strategy["recommended_strategy"] in {
        "Digital self-cure", "Telecalling follow-up", "Field-agent escalation", "Manager review"
    }
    assert strategy["reason"]


def test_reassessment_creates_version_record():
    db = MockDatabase()
    assessment = asyncio.run(reassess_case(db, "REC-002"))
    assert assessment["engine_version"] == "rule-v1"
    assert len(db.risk_assessments.documents) == 1


def test_valid_status_values_are_complete():
    assert set(VALID_RECOVERY_STATUSES) == {
        "Resolved", "Escalated", "Partially Recovered", "Overdue", "Promise to Pay"
    }

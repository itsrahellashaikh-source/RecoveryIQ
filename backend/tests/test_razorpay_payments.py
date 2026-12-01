import hashlib
import hmac
import json

from fastapi.testclient import TestClient

import app.api.payment_operations as payment_api
import app.core.security as security
import app.services.payment_service as payment_service
from app.main import app


class MockCursor:
    def __init__(self, documents):
        self.documents = list(documents)

    def sort(self, *args):
        return self

    async def to_list(self, length=None):
        return self.documents[:length] if length is not None else self.documents


class MockCollection:
    def __init__(self, documents=None):
        self.documents = list(documents or [])

    def find(self, query=None):
        query = query or {}
        docs = [dict(d) for d in self.documents if all(d.get(k) == v for k, v in query.items())]
        return MockCursor(docs)

    async def find_one(self, query):
        for doc in self.documents:
            if all(doc.get(k) == v for k, v in query.items()):
                return dict(doc)
        return None

    async def insert_one(self, document):
        self.documents.append(dict(document))

    async def update_one(self, query, update, upsert=False):
        for index, doc in enumerate(self.documents):
            if all(doc.get(k) == v for k, v in query.items()):
                self.documents[index].update(update.get("$set", {}))
                return


class MockDatabase:
    def __init__(self):
        self.recovery_cases = MockCollection([
            {
                "account_id": "REC-101",
                "borrower_id": "BOR-101",
                "loan_amount": 100000,
                "outstanding_amount": 25000,
                "emi_amount": 5000,
                "recovered_amount": 75000,
                "recovery_status": "Overdue",
            },
            {
                "account_id": "REC-RESOLVED",
                "borrower_id": "BOR-999",
                "loan_amount": 50000,
                "outstanding_amount": 0,
                "emi_amount": 2500,
                "recovered_amount": 50000,
                "recovery_status": "Resolved",
            },
        ])
        self.payment_requests = MockCollection()
        self.payment_transactions = MockCollection()
        self.case_lifecycle = MockCollection()
        self.audit_logs = MockCollection()


def test_razorpay_order_pending_state_and_duplicate_order_prevention(monkeypatch):
    db = MockDatabase()
    monkeypatch.setenv("RAZORPAY_KEY_ID", "rzp_test_demo123")
    monkeypatch.setenv("RAZORPAY_KEY_SECRET", "rzp_secret_demo123")
    monkeypatch.setattr(payment_api, "database", db)

    remote_calls = []

    async def fake_remote_order(**kwargs):
        remote_calls.append(kwargs)
        return {"id": "order_RzpTest001", "amount": kwargs["amount_paise"], "currency": "INR"}

    monkeypatch.setattr(payment_service, "_create_remote_razorpay_order", fake_remote_order)
    app.dependency_overrides[security.get_current_user] = lambda: {"user_id": "USR-1", "role": "Executive"}
    try:
        with TestClient(app) as client:
            first = client.post(
                "/operations/payments/razorpay/order",
                json={"account_id": "REC-101", "payment_option": "emi", "idempotency_key": "KEY-RZP-1"},
            )
            replay = client.post(
                "/operations/payments/razorpay/order",
                json={"account_id": "REC-101", "payment_option": "emi", "idempotency_key": "KEY-RZP-1"},
            )
            pending_receipt = client.get("/operations/payments/receipt/order_RzpTest001")
            history = client.get("/operations/payments/transactions?account_id=REC-101")
    finally:
        app.dependency_overrides.clear()

    assert first.status_code == 200
    body = first.json()
    assert body["order_id"] == "order_RzpTest001"
    assert body["amount"] == 5000.0
    assert body["amount_paise"] == 500000
    assert body["status"] == "Pending"
    assert body["key_id"] == "rzp_test_demo123"
    assert "rzp_secret_demo123" not in first.text
    assert len(remote_calls) == 1
    assert replay.status_code == 200
    assert replay.json()["idempotent_replay"] is True
    # Pending payment does not update recovery case or issue a receipt
    assert db.recovery_cases.documents[0]["outstanding_amount"] == 25000
    assert pending_receipt.status_code == 409
    assert history.status_code == 200
    assert history.json()[0]["status"] == "Pending"


def test_razorpay_amount_validation_rejects_invalid_and_resolved_cases(monkeypatch):
    db = MockDatabase()
    monkeypatch.setenv("RAZORPAY_KEY_ID", "rzp_test_demo123")
    monkeypatch.setenv("RAZORPAY_KEY_SECRET", "rzp_secret_demo123")
    monkeypatch.setattr(payment_api, "database", db)
    app.dependency_overrides[security.get_current_user] = lambda: {"user_id": "USR-1", "role": "Executive"}
    try:
        with TestClient(app) as client:
            excessive = client.post(
                "/operations/payments/razorpay/order",
                json={"account_id": "REC-101", "payment_option": "custom", "custom_amount": 999999, "idempotency_key": "KEY-BAD-1"},
            )
            zero_amount = client.post(
                "/operations/payments/razorpay/order",
                json={"account_id": "REC-101", "payment_option": "custom", "custom_amount": 0, "idempotency_key": "KEY-BAD-2"},
            )
            resolved_case = client.post(
                "/operations/payments/razorpay/order",
                json={"account_id": "REC-RESOLVED", "payment_option": "emi", "idempotency_key": "KEY-BAD-3"},
            )
    finally:
        app.dependency_overrides.clear()

    assert excessive.status_code == 422
    assert zero_amount.status_code == 422
    assert resolved_case.status_code == 422


def test_razorpay_successful_verification_updates_balance_history_and_receipt(monkeypatch):
    db = MockDatabase()
    secret = "rzp_secret_demo123"
    monkeypatch.setenv("RAZORPAY_KEY_ID", "rzp_test_demo123")
    monkeypatch.setenv("RAZORPAY_KEY_SECRET", secret)
    monkeypatch.setattr(payment_api, "database", db)

    async def fake_remote_order(**kwargs):
        return {"id": "order_RzpTest002", "amount": kwargs["amount_paise"], "currency": "INR"}

    monkeypatch.setattr(payment_service, "_create_remote_razorpay_order", fake_remote_order)
    app.dependency_overrides[security.get_current_user] = lambda: {"user_id": "USR-1", "role": "Executive"}
    try:
        with TestClient(app) as client:
            created = client.post(
                "/operations/payments/razorpay/order",
                json={"account_id": "REC-101", "payment_option": "emi", "idempotency_key": "KEY-RZP-2"},
            )
            assert created.status_code == 200

            bad = client.post(
                "/operations/payments/razorpay/verify",
                json={"razorpay_order_id": "order_RzpTest002", "razorpay_payment_id": "pay_RzpTest002", "razorpay_signature": "tampered_sig"},
            )
            assert bad.status_code == 400
            assert db.recovery_cases.documents[0]["outstanding_amount"] == 25000

            valid_sig = hmac.new(secret.encode("utf-8"), b"order_RzpTest002|pay_RzpTest002", hashlib.sha256).hexdigest()
            verified = client.post(
                "/operations/payments/razorpay/verify",
                json={"razorpay_order_id": "order_RzpTest002", "razorpay_payment_id": "pay_RzpTest002", "razorpay_signature": valid_sig},
            )
            assert verified.status_code == 200
            verify_body = verified.json()
            assert verify_body["verified"] is True
            assert verify_body["receipt"]["brand"] == "RecoverIQ"
            assert verify_body["receipt"]["receipt_number"].startswith("RCPT-")
            assert verify_body["receipt"]["account_id"] == "REC-101"
            assert verify_body["receipt"]["amount"] == 5000.0
            assert verify_body["receipt"]["razorpay_payment_id"] == "pay_RzpTest002"
            assert verify_body["receipt"]["status"] == "Successful"
            assert db.recovery_cases.documents[0]["recovered_amount"] == 80000
            assert db.recovery_cases.documents[0]["outstanding_amount"] == 20000
            assert db.recovery_cases.documents[0]["recovery_status"] == "Partially Recovered"

            # Duplicate verification with same payment ID is idempotent and does not double-credit
            replay = client.post(
                "/operations/payments/razorpay/verify",
                json={"razorpay_order_id": "order_RzpTest002", "razorpay_payment_id": "pay_RzpTest002", "razorpay_signature": valid_sig},
            )
            assert replay.status_code == 200
            assert replay.json()["already_verified"] is True
            assert db.recovery_cases.documents[0]["outstanding_amount"] == 20000

            # Different payment ID on already-paid order is rejected with 409 Conflict
            other_sig = hmac.new(secret.encode("utf-8"), b"order_RzpTest002|pay_Other999", hashlib.sha256).hexdigest()
            conflict = client.post(
                "/operations/payments/razorpay/verify",
                json={"razorpay_order_id": "order_RzpTest002", "razorpay_payment_id": "pay_Other999", "razorpay_signature": other_sig},
            )
            assert conflict.status_code == 409

            receipt_res = client.get("/operations/payments/receipt/order_RzpTest002")
            assert receipt_res.status_code == 200
            assert receipt_res.json()["receipt_number"] == verify_body["receipt"]["receipt_number"]

            history = client.get("/operations/payments/transactions?account_id=REC-101")
            assert history.status_code == 200
            assert history.json()[0]["status"] == "Successful"
            assert history.json()[0]["verified"] is True
            assert history.json()[0]["provider_event_id"] == "pay_RzpTest002"
    finally:
        app.dependency_overrides.clear()


def test_razorpay_failed_and_cancelled_do_not_update_case_balance(monkeypatch):
    db = MockDatabase()
    monkeypatch.setenv("RAZORPAY_KEY_ID", "rzp_test_demo123")
    monkeypatch.setenv("RAZORPAY_KEY_SECRET", "rzp_secret_demo123")
    monkeypatch.setattr(payment_api, "database", db)

    counter = {"n": 0}

    async def fake_remote_order(**kwargs):
        counter["n"] += 1
        return {"id": f"order_FailCancel_{counter['n']}", "amount": kwargs["amount_paise"], "currency": "INR"}

    monkeypatch.setattr(payment_service, "_create_remote_razorpay_order", fake_remote_order)
    app.dependency_overrides[security.get_current_user] = lambda: {"user_id": "USR-1", "role": "Executive"}
    try:
        with TestClient(app) as client:
            client.post("/operations/payments/razorpay/order", json={"account_id": "REC-101", "payment_option": "emi", "idempotency_key": "K-CANCEL"})
            cancelled = client.post(
                "/operations/payments/razorpay/failure",
                json={"razorpay_order_id": "order_FailCancel_1", "status": "Cancelled", "reason": "Dismissed"},
            )
            assert cancelled.status_code == 200
            assert cancelled.json()["status"] == "Cancelled"
            assert cancelled.json()["verified"] is False
            assert client.get("/operations/payments/receipt/order_FailCancel_1").status_code == 409

            client.post("/operations/payments/razorpay/order", json={"account_id": "REC-101", "payment_option": "emi", "idempotency_key": "K-FAIL"})
            failed = client.post(
                "/operations/payments/razorpay/failure",
                json={"razorpay_order_id": "order_FailCancel_2", "status": "Failed", "reason": "Insufficient funds", "razorpay_payment_id": "pay_Failed2"},
            )
            assert failed.status_code == 200
            assert failed.json()["status"] == "Failed"
            assert failed.json()["verified"] is False
            assert client.get("/operations/payments/receipt/order_FailCancel_2").status_code == 409
    finally:
        app.dependency_overrides.clear()

    assert db.recovery_cases.documents[0]["outstanding_amount"] == 25000
    assert db.recovery_cases.documents[0]["recovered_amount"] == 75000
    assert db.recovery_cases.documents[0]["recovery_status"] == "Overdue"


def test_razorpay_payment_link_and_webhook_settlement(monkeypatch):
    db = MockDatabase()
    monkeypatch.setenv("RAZORPAY_KEY_ID", "rzp_test_demo123")
    monkeypatch.setenv("RAZORPAY_KEY_SECRET", "rzp_secret_demo123")
    monkeypatch.setenv("RAZORPAY_WEBHOOK_SECRET", "wh_secret_demo123")
    monkeypatch.setattr(payment_api, "database", db)

    async def fake_remote_link(**kwargs):
        return {"id": "plink_Test001", "short_url": "https://rzp.io/i/plink_Test001", "amount": kwargs["amount_paise"], "currency": "INR"}

    monkeypatch.setattr(payment_service, "_create_remote_razorpay_payment_link", fake_remote_link)
    app.dependency_overrides[security.get_current_user] = lambda: {"user_id": "USR-1", "role": "Executive"}
    try:
        with TestClient(app) as client:
            link_res = client.post(
                "/operations/payments/razorpay/payment-link",
                json={"account_id": "REC-101", "payment_option": "full_outstanding", "idempotency_key": "KEY-LINK-1"},
            )
            assert link_res.status_code == 200
            assert link_res.json()["short_url"] == "https://rzp.io/i/plink_Test001"
            assert link_res.json()["amount"] == 25000.0
            assert db.recovery_cases.documents[0]["outstanding_amount"] == 25000

            webhook_body = json.dumps({
                "event": "payment_link.paid",
                "payload": {
                    "payment_link": {"entity": {"id": "plink_Test001"}},
                    "payment": {"entity": {"id": "pay_LinkPaid001"}},
                },
            }).encode("utf-8")
            bad_wh = client.post(
                "/operations/payments/razorpay/webhook",
                content=webhook_body,
                headers={"X-Razorpay-Signature": "wrong", "Content-Type": "application/json"},
            )
            assert bad_wh.status_code == 401

            good_sig = hmac.new(b"wh_secret_demo123", webhook_body, hashlib.sha256).hexdigest()
            good_wh = client.post(
                "/operations/payments/razorpay/webhook",
                content=webhook_body,
                headers={"X-Razorpay-Signature": good_sig, "Content-Type": "application/json"},
            )
            assert good_wh.status_code == 200
            assert good_wh.json()["verified"] is True
            assert good_wh.json()["receipt"]["razorpay_payment_id"] == "pay_LinkPaid001"
            assert db.recovery_cases.documents[0]["outstanding_amount"] == 0
            assert db.recovery_cases.documents[0]["recovery_status"] == "Resolved"
    finally:
        app.dependency_overrides.clear()


def test_demo_payment_success_updates_balance_once_and_issues_demo_receipt(monkeypatch):
    db = MockDatabase()
    monkeypatch.delenv("ENVIRONMENT", raising=False)
    monkeypatch.delenv("APP_ENV", raising=False)
    monkeypatch.setenv("RECOVERYIQ_ENABLE_DEMO_PAYMENTS", "true")
    monkeypatch.setattr(payment_api, "database", db)
    app.dependency_overrides[security.get_current_user] = lambda: {"user_id": "USR-1", "role": "Executive"}
    try:
        with TestClient(app) as client:
            cfg = client.get("/operations/payments/demo/config")
            assert cfg.status_code == 200
            assert cfg.json()["demo_payments_enabled"] is True

            first = client.post(
                "/operations/payments/demo",
                json={
                    "account_id": "REC-101",
                    "payment_option": "emi",
                    "idempotency_key": "DEMO-IDEM-1",
                    "outcome": "Successful",
                },
            )
            replay = client.post(
                "/operations/payments/demo",
                json={
                    "account_id": "REC-101",
                    "payment_option": "emi",
                    "idempotency_key": "DEMO-IDEM-1",
                    "outcome": "Successful",
                },
            )
            resolve = client.post(
                "/operations/payments/demo",
                json={
                    "account_id": "REC-101",
                    "payment_option": "full_outstanding",
                    "idempotency_key": "DEMO-IDEM-2",
                    "outcome": "Successful",
                },
            )
            history = client.get("/operations/payments/transactions?account_id=REC-101")
    finally:
        app.dependency_overrides.clear()

    assert first.status_code == 200
    body = first.json()
    assert body["status"] == "Successful"
    assert body["provider"] == "Demo"
    assert body["is_simulated"] is True
    assert body["verified"] is True
    assert body["receipt"]["provider"] == "Demo"
    assert body["receipt"]["is_simulated"] is True
    assert body["receipt"]["amount"] == 5000.0

    # Replay with same idempotency_key must not debit balance a second time
    assert replay.status_code == 200
    assert replay.json()["idempotent_replay"] is True
    assert replay.json()["already_verified"] is True

    # Full remaining balance settles to Resolved and 0 outstanding
    assert resolve.status_code == 200
    assert db.recovery_cases.documents[0]["outstanding_amount"] == 0
    assert db.recovery_cases.documents[0]["recovered_amount"] == 100000
    assert db.recovery_cases.documents[0]["recovery_status"] == "Resolved"
    assert len(history.json()) == 2
    assert all(item["is_simulated"] is True for item in history.json())


def test_demo_payment_failed_and_cancelled_do_not_update_case_or_issue_receipt(monkeypatch):
    db = MockDatabase()
    monkeypatch.setenv("RECOVERYIQ_ENABLE_DEMO_PAYMENTS", "true")
    monkeypatch.setattr(payment_api, "database", db)
    app.dependency_overrides[security.get_current_user] = lambda: {"user_id": "USR-1", "role": "Executive"}
    try:
        with TestClient(app) as client:
            failed = client.post(
                "/operations/payments/demo",
                json={
                    "account_id": "REC-101",
                    "payment_option": "emi",
                    "idempotency_key": "DEMO-FAIL-1",
                    "outcome": "Failed",
                    "reason": "Simulated failure",
                },
            )
            cancelled = client.post(
                "/operations/payments/demo",
                json={
                    "account_id": "REC-101",
                    "payment_option": "emi",
                    "idempotency_key": "DEMO-CANCEL-1",
                    "outcome": "Cancelled",
                },
            )
            failed_ref = failed.json()["transaction"]["transaction_reference"]
            receipt_try = client.get(f"/operations/payments/receipt/{failed_ref}")
    finally:
        app.dependency_overrides.clear()

    assert failed.status_code == 200
    assert failed.json()["status"] == "Failed"
    assert failed.json()["receipt"] is None
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "Cancelled"
    assert cancelled.json()["receipt"] is None
    assert receipt_try.status_code == 409
    assert db.recovery_cases.documents[0]["outstanding_amount"] == 25000
    assert db.recovery_cases.documents[0]["recovered_amount"] == 75000
    assert db.recovery_cases.documents[0]["recovery_status"] == "Overdue"


def test_demo_payment_disabled_by_default_in_production(monkeypatch):
    db = MockDatabase()
    monkeypatch.delenv("RECOVERYIQ_ENABLE_DEMO_PAYMENTS", raising=False)
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setattr(payment_api, "database", db)
    app.dependency_overrides[security.get_current_user] = lambda: {"user_id": "USR-1", "role": "Executive"}
    try:
        with TestClient(app) as client:
            cfg = client.get("/operations/payments/demo/config")
            denied = client.post(
                "/operations/payments/demo",
                json={
                    "account_id": "REC-101",
                    "payment_option": "emi",
                    "idempotency_key": "DEMO-PROD-1",
                    "outcome": "Successful",
                },
            )
    finally:
        app.dependency_overrides.clear()

    assert cfg.status_code == 200
    assert cfg.json()["demo_payments_enabled"] is False
    assert denied.status_code == 403
    assert db.recovery_cases.documents[0]["outstanding_amount"] == 25000

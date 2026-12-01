from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
from fastapi import HTTPException

import app.core.security as security
import app.api.case_management as case_api
import app.api.recovery as recovery_api
from app.core.access import ensure_case_access, ensure_borrower_access
from app.core.permissions import require_permission
from app.main import app


class FakeCollection:
    def __init__(self, documents=None):
        self.documents = list(documents or [])

    async def find_one(self, query, projection=None):
        for document in self.documents:
            if all(document.get(key) == value for key, value in query.items()):
                return dict(document)
        return None


class FakeDB:
    def __init__(self, cases):
        self.recovery_cases = FakeCollection(cases)


def test_unauthenticated_sensitive_read_denied():
    from app.core.security import get_current_user
    async def no_session():
        raise HTTPException(status_code=401, detail="Invalid session")
    app.dependency_overrides[get_current_user] = no_session
    try:
        with TestClient(app) as client:
            response = client.get("/case-management/cases/REC-1/detail")
    finally:
        app.dependency_overrides.clear()
    assert response.status_code == 401


def test_unauthorized_role_denied():
    from app.core.security import get_current_user
    async def invalid_role():
        return {"user_id": "USER-1", "role": "Unknown"}
    app.dependency_overrides[get_current_user] = invalid_role
    try:
        with TestClient(app) as client:
            response = client.post("/operations/payments/requests", json={"account_id": "REC-1", "borrower_id": "BOR-1", "amount": 5, "currency": "INR", "idempotency_key": "K"})
    finally:
        app.dependency_overrides.clear()
    assert response.status_code == 403


def test_field_agent_only_accesses_assigned_case(monkeypatch):
    db = FakeDB([
        {"account_id": "REC-OWN", "borrower_id": "BOR-1", "assigned_agent_id": "AG-1"},
        {"account_id": "REC-OTHER", "borrower_id": "BOR-2", "assigned_agent_id": "AG-2"},
    ])
    monkeypatch.setattr(case_api, "database", db)
    user = {"user_id": "U-1", "role": "Field Agent", "agent_id": "AG-1"}
    import asyncio
    own = asyncio.run(ensure_case_access(db, user, "REC-OWN"))
    assert own["account_id"] == "REC-OWN"
    try:
        asyncio.run(ensure_case_access(db, user, "REC-OTHER"))
        assert False
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 404


def test_field_agent_borrower_access_is_limited_to_assigned_accounts():
    db = FakeDB([
        {"account_id": "REC-OWN", "borrower_id": "BOR-1", "assigned_agent_id": "AG-1"},
        {"account_id": "REC-OTHER", "borrower_id": "BOR-2", "assigned_agent_id": "AG-2"},
    ])
    user = {"user_id": "U-1", "role": "Field Agent", "agent_id": "AG-1"}
    import asyncio
    asyncio.run(ensure_borrower_access(db, user, "BOR-1"))
    try:
        asyncio.run(ensure_borrower_access(db, user, "BOR-2"))
        assert False
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 404


def test_frontend_supplied_agent_id_cannot_override_identity(monkeypatch):
    from app.core.access import authenticated_agent_id
    user = {"user_id": "USER-1", "role": "Field Agent", "agent_id": "DB-AGENT"}
    assert authenticated_agent_id(user) == "DB-AGENT"


def test_case_read_permission_denies_unknown_role():
    dependency = require_permission("cases:read")
    import asyncio
    try:
        asyncio.run(dependency({"user_id": "U-1", "role": "Unknown"}))
        assert False
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 403


def test_expired_session_is_rejected(monkeypatch):
    class SessionCollection:
        async def find_one(self, query):
            return {"token": query["token"], "user_id": "U-1", "expires_at": datetime.now(timezone.utc) - timedelta(minutes=1)}
        async def delete_one(self, query):
            self.deleted = True
    class Users:
        async def find_one(self, query):
            return {"user_id": "U-1", "role": "Executive", "is_active": True}
    class FakeDatabase:
        sessions = SessionCollection()
        users = Users()
    class Request:
        headers = {"Authorization": "Bearer token"}
        cookies = {}
    monkeypatch.setattr(security, "database", FakeDatabase())
    import asyncio
    try:
        asyncio.run(security.get_current_user(Request()))
        assert False
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 401


def test_disabled_user_session_rejected(monkeypatch):
    class SessionCollection:
        async def find_one(self, query):
            return {"token": query["token"], "user_id": "U-1", "expires_at": datetime.now(timezone.utc) + timedelta(minutes=1)}
    class Users:
        async def find_one(self, query):
            return {"user_id": "U-1", "role": "Executive", "is_active": False}
    class FakeDatabase:
        sessions = SessionCollection()
        users = Users()
    class Request:
        headers = {"Authorization": "Bearer token"}
        cookies = {}
    monkeypatch.setattr(security, "database", FakeDatabase())
    import asyncio
    try:
        asyncio.run(security.get_current_user(Request()))
        assert False
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 401

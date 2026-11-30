import asyncio
from copy import deepcopy
from datetime import datetime, timezone
from types import SimpleNamespace

import httpx

import app.api.admin_operations as admin_api
import app.core.security as security
from app.main import app


class FakeCursor:
    def __init__(self, documents):
        self.documents = documents

    def sort(self, key, direction):
        self.documents.sort(key=lambda item: item.get(key, datetime.min.replace(tzinfo=timezone.utc)), reverse=direction < 0)
        return self

    async def to_list(self, length=None):
        return self.documents[:length]


class FakeCollection:
    def __init__(self, documents=None):
        self.documents = deepcopy(documents or [])

    @staticmethod
    def _value(document, key):
        value = document
        for part in key.split("."):
            if not isinstance(value, dict) or part not in value:
                return None
            value = value[part]
        return value

    def _matches(self, document, query):
        for key, expected in query.items():
            value = self._value(document, key)
            if isinstance(expected, dict) and "$exists" in expected:
                if (value is not None) != expected["$exists"]:
                    return False
            elif value != expected:
                return False
        return True

    @staticmethod
    def _project(document, projection):
        if not projection:
            return deepcopy(document)
        included = {key for key, flag in projection.items() if flag and key != "_id"}
        if included:
            return {key: deepcopy(value) for key, value in document.items() if key in included}
        return {key: deepcopy(value) for key, value in document.items() if not projection.get(key, 0)}

    async def find_one(self, query, projection=None):
        for document in self.documents:
            if self._matches(document, query):
                return self._project(document, projection)
        return None

    def find(self, query, projection=None):
        documents = [
            self._project(document, projection)
            for document in self.documents
            if self._matches(document, query)
        ]
        return FakeCursor(documents)

    async def update_one(self, query, update):
        for document in self.documents:
            if self._matches(document, query):
                document.update(deepcopy(update.get("$set", {})))
                return SimpleNamespace(matched_count=1)
        return SimpleNamespace(matched_count=0)

    async def insert_one(self, document):
        self.documents.append(deepcopy(document))


class FakeDatabase:
    def __init__(self, users):
        self.users = FakeCollection(users)
        self.audit_logs = FakeCollection()


def test_executive_can_review_and_approve_without_changing_role(monkeypatch):
    db = FakeDatabase([{
        "user_id": "USR-PENDING",
        "name": "Institution Contact",
        "email": "private@example.test",
        "role": "Field Agent",
        "is_active": True,
        "account_status": "pending",
        "password_hash": "never-return-this",
        "institution": {"name": "Example Finance"},
        "created_at": datetime.now(timezone.utc),
    }])
    monkeypatch.setattr(admin_api, "database", db)

    async def executive_user():
        return {"user_id": "USR-EXEC", "role": "Executive"}

    app.dependency_overrides[security.get_current_user] = executive_user

    async def run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            queue = await client.get("/operations/admin/users/pending-institutions")
            approved = await client.post(
                "/operations/admin/users/USR-PENDING/approve-institution",
                json={"reason": "Verified institution records"},
            )
            repeat = await client.post(
                "/operations/admin/users/USR-PENDING/approve-institution",
                json={"reason": "Second approval attempt"},
            )
        return queue, approved, repeat

    try:
        queue, approved, repeat = asyncio.run(run())
    finally:
        app.dependency_overrides.clear()

    assert queue.status_code == 200
    assert queue.json()["total"] == 1
    assert "password_hash" not in queue.text
    assert approved.status_code == 200
    assert approved.json()["account_status"] == "active"
    assert approved.json()["role"] == "Field Agent"
    assert db.users.documents[0]["account_status"] == "active"
    assert db.users.documents[0]["role"] == "Field Agent"
    assert db.audit_logs.documents[0]["action"] == "Institution Approved"
    assert repeat.status_code == 409


def test_field_agent_cannot_list_or_approve_institutions(monkeypatch):
    db = FakeDatabase([{
        "user_id": "USR-PENDING",
        "role": "Field Agent",
        "is_active": True,
        "account_status": "pending",
        "institution": {"name": "Example Finance"},
    }])
    monkeypatch.setattr(admin_api, "database", db)

    async def field_agent():
        return {"user_id": "USR-AGENT", "role": "Field Agent"}

    app.dependency_overrides[security.get_current_user] = field_agent

    async def run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            return await client.post(
                "/operations/admin/users/USR-PENDING/approve-institution",
                json={"reason": "Not authorized"},
            )

    try:
        response = asyncio.run(run())
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 403
    assert db.users.documents[0]["account_status"] == "pending"

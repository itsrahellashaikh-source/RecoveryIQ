from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
from app.database.supabase_client import DuplicateRecordError

import app.api.auth as auth_api
import app.core.security as security
from app.main import app


class FakeCollection:
    def __init__(self, documents=None):
        self.documents = list(documents or [])

    async def find_one(self, query, projection=None):
        for document in self.documents:
            if all(
                document.get(key) != value["$ne"]
                if isinstance(value, dict) and "$ne" in value
                else document.get(key) == value
                for key, value in query.items()
            ):
                return dict(document)
        return None

    async def insert_one(self, document):
        self.documents.append(dict(document))

    async def update_one(self, query, update):
        for document in self.documents:
            if all(document.get(key) == value for key, value in query.items()):
                document.update(update.get("$set", {}))
                return

    async def delete_one(self, query):
        self.documents = [
            document for document in self.documents
            if not all(document.get(key) == value for key, value in query.items())
        ]


class FakeDatabase:
    def __init__(self, users=None, sessions=None, audit_logs=None):
        self.users = FakeCollection(users)
        self.sessions = FakeCollection(sessions)
        self.audit_logs = FakeCollection(audit_logs)


def test_password_hash_is_not_plaintext_and_verifies(monkeypatch):
    password = "StrongInstitution123!"
    password_hash = security.hash_password(password)
    assert password_hash != password
    assert password_hash.startswith("pbkdf2_sha256$")
    assert security.verify_password(password, password_hash)
    assert not security.verify_password("WrongPassword123!", password_hash)


def test_registration_persists_active_low_privilege_user(monkeypatch):
    db = FakeDatabase()
    monkeypatch.setattr(auth_api, "database", db)

    with TestClient(app) as client:
        response = client.post("/api/v1/auth/register-institution", json={
            "institution_name": "Example Bank",
            "institution_type": "Bank",
            "contact_full_name": "Institution Admin",
            "business_email": "admin@examplebank.com",
            "password": "StrongInstitution123!",
        })

    assert response.status_code == 201
    assert db.users.documents
    user = db.users.documents[0]
    assert user["email"] == "admin@examplebank.com"
    assert user["account_status"] == "active"
    assert user["role"] == "Executive"
    assert user["password_hash"] != "StrongInstitution123!"


def test_registration_allows_immediate_login_and_rejects_duplicate_email(monkeypatch):
    db = FakeDatabase()
    monkeypatch.setattr(auth_api, "database", db)

    with TestClient(app) as client:
        registration = client.post("/api/v1/auth/register-institution", json={
            "institution_name": "Example Finance",
            "institution_type": "NBFC",
            "contact_full_name": "Prototype Contact",
            "business_email": "prototype@example.test",
            "business_phone": "+91 9876543210",
            "password": "StrongInstitution123!",
        })
        login = client.post("/api/v1/auth/login", json={
            "email": "prototype@example.test",
            "password": "StrongInstitution123!",
            "remember_me": False,
        })
        duplicate = client.post("/api/v1/auth/register-institution", json={
            "institution_name": "Example Finance",
            "institution_type": "NBFC",
            "contact_full_name": "Another Contact",
            "business_email": " PROTOTYPE@example.test ",
            "business_phone": "+91 9876543211",
            "password": "AnotherStrongPassword123!",
        })

    assert registration.status_code == 201
    assert "now sign in" in registration.json()["message"]
    assert db.users.documents[0]["account_status"] == "active"
    assert db.users.documents[0]["institution"]["name"] == "Example Finance"
    assert db.users.documents[0]["password_hash"] != "StrongInstitution123!"
    assert login.status_code == 200
    assert "recoveriq_session=" in login.headers.get("set-cookie", "")
    assert duplicate.status_code == 409


def test_registration_maps_concurrent_duplicate_key_to_conflict(monkeypatch):
    db = FakeDatabase()

    async def concurrent_duplicate(document):
        raise DuplicateRecordError("duplicate key")

    monkeypatch.setattr(db.users, "insert_one", concurrent_duplicate)
    monkeypatch.setattr(auth_api, "database", db)

    with TestClient(app) as client:
        response = client.post("/api/v1/auth/register-institution", json={
            "institution_name": "Example Finance",
            "institution_type": "NBFC",
            "contact_full_name": "Prototype Contact",
            "business_email": "prototype@example.test",
            "business_phone": "+91 9876543210",
            "password": "StrongInstitution123!",
        })

    assert response.status_code == 409
    assert "already exists" in response.json()["detail"]


def test_login_sets_httponly_cookie_and_invalid_password_is_rejected(monkeypatch):
    password_hash = security.hash_password("StrongInstitution123!")
    db = FakeDatabase(users=[{
        "user_id": "USR-1",
        "name": "Test User",
        "email": "admin@examplebank.com",
        "role": "Executive",
        "agent_id": None,
        "account_status": "active",
        "is_active": True,
        "password_hash": password_hash,
    }])
    monkeypatch.setattr(auth_api, "database", db)

    with TestClient(app) as client:
        invalid = client.post("/api/v1/auth/login", json={
            "email": "admin@examplebank.com",
            "password": "WrongPassword",
            "remember_me": False,
        })
        valid = client.post("/api/v1/auth/login", json={
            "email": "admin@examplebank.com",
            "password": "StrongInstitution123!",
            "remember_me": False,
        })

        set_cookie = valid.headers.get("set-cookie", "")
        assert "recoveriq_session=" in set_cookie
        assert "HttpOnly" in set_cookie
        assert db.sessions.documents

    assert invalid.status_code == 401
    assert valid.status_code == 200


def test_logout_revokes_session(monkeypatch):
    db = FakeDatabase(
        users=[{"user_id": "USR-1", "role": "Executive", "name": "Test"}],
        sessions=[{"token": "session-token", "user_id": "USR-1", "expires_at": datetime.now(timezone.utc) + timedelta(hours=1)}],
    )
    monkeypatch.setattr(auth_api, "database", db)

    with TestClient(app) as client:
        response = client.post(
            "/api/v1/auth/logout",
            cookies={"recoveriq_session": "session-token"},
        )

    assert response.status_code == 200
    assert db.sessions.documents == []


def test_profile_update_and_password_change_require_authenticated_session(monkeypatch):
    password_hash = security.hash_password("CurrentPassword123!")
    db = FakeDatabase(
        users=[{
            "user_id": "USR-1",
            "name": "Test User",
            "email": "admin@examplebank.com",
            "role": "Executive",
            "agent_id": None,
            "phone": "+91 9876543210",
            "designation": "Administrator",
            "institution": {"name": "Example Bank"},
            "created_at": datetime.now(timezone.utc),
            "account_status": "active",
            "is_active": True,
            "password_hash": password_hash,
        }],
        sessions=[{
            "token": "session-token",
            "user_id": "USR-1",
            "expires_at": datetime.now(timezone.utc) + timedelta(hours=1),
        }],
    )
    monkeypatch.setattr(auth_api, "database", db)
    monkeypatch.setattr(security, "database", db)

    with TestClient(app) as client:
        profile = client.patch("/api/v1/auth/me", cookies={"recoveriq_session": "session-token"}, json={
            "name": "Updated Name",
            "email": "updated@examplebank.com",
            "phone": "+91 9999999999",
            "designation": "Operations Director",
            "avatar": "",
        })
        password = client.post("/api/v1/auth/change-password", cookies={"recoveriq_session": "session-token"}, json={
            "current_password": "CurrentPassword123!",
            "new_password": "ReplacementPassword123!",
        })

    assert profile.status_code == 200
    assert profile.json()["name"] == "Updated Name"
    assert profile.json()["email"] == "updated@examplebank.com"
    assert db.users.documents[0]["designation"] == "Operations Director"
    assert password.status_code == 200
    assert security.verify_password("ReplacementPassword123!", db.users.documents[0]["password_hash"])
    assert not security.verify_password("CurrentPassword123!", db.users.documents[0]["password_hash"])


def test_password_reset_does_not_claim_email_was_sent_without_provider():
    with TestClient(app) as client:
        response = client.post("/api/v1/auth/forgot-password", json={"email": "admin@examplebank.com"})

    assert response.status_code == 503
    assert "No email was sent" in response.json()["detail"]

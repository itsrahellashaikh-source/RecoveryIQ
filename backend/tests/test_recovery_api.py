import asyncio
from types import SimpleNamespace

import httpx
from fastapi.testclient import TestClient

from app.database.connection import (
    INDEX_DEFINITIONS,
    close_mongodb,
    configure_mongodb,
    database_status,
    ensure_indexes,
)
from app.main import app


class MockCollection:
    def __init__(self):
        self.calls = []

    async def create_index(self, keys, **kwargs):
        self.calls.append((keys, kwargs))
        return kwargs.get("name")


class MockAdmin:
    def __init__(self, ping_error=None):
        self.ping_error = ping_error

    async def command(self, command):
        if command == "ping" and self.ping_error:
            raise self.ping_error
        return {"ok": 1}


class MockMongoClient:
    def __init__(self, ping_error=None):
        self.admin = MockAdmin(ping_error)
        self.closed = False

    async def close(self):
        self.closed = True


def test_health_reports_missing_mongodb_without_fallback():
    configure_mongodb(None, "recoveriq")
    with TestClient(app) as client:
        health = client.get("/health")

    assert health.status_code == 200
    assert health.json()["database"] == "not_configured"


def test_successful_ping_is_mocked_as_connected():
    client = MockMongoClient()
    status = asyncio.run(database_status(client, object()))
    assert status == "connected"


def test_failed_ping_is_mocked_as_unavailable():
    client = MockMongoClient(RuntimeError("unreachable"))
    status = asyncio.run(database_status(client, object()))
    assert status == "unavailable"


def test_client_shutdown_is_mocked():
    client = MockMongoClient()
    asyncio.run(close_mongodb(client))
    assert client.closed is True


def test_unique_account_id_index_is_defined():
    definition = next(d for d in INDEX_DEFINITIONS if d.name == "uq_recovery_account_id")
    assert definition.collection == "recovery_cases"
    assert definition.keys == "account_id"
    assert definition.unique is True


def test_unique_user_email_index_is_defined():
    definition = next(d for d in INDEX_DEFINITIONS if d.name == "uq_user_email")
    assert definition.collection == "users"
    assert definition.keys == "email"
    assert definition.unique is True


def test_index_initialization_uses_testable_definitions():
    collections = {
        "recovery_cases": MockCollection(),
        "users": MockCollection(),
    }
    database = SimpleNamespace(**collections)
    definitions = tuple(
        definition for definition in INDEX_DEFINITIONS
        if definition.name in {"uq_recovery_account_id", "uq_user_email"}
    )

    asyncio.run(ensure_indexes(database, definitions))

    assert collections["recovery_cases"].calls == [
        ("account_id", {"name": "uq_recovery_account_id", "unique": True})
    ]
    assert collections["users"].calls == [
        ("email", {"name": "uq_user_email", "unique": True})
    ]


def test_core_routes_require_mongodb_configuration():
    configure_mongodb(None, "recoveriq")
    with TestClient(app) as client:
        cases = client.get("/cases")
        kpi = client.get("/kpi")

    assert cases.status_code == 503
    assert kpi.status_code == 503


def test_openapi_documents_existing_api_contract():
    with TestClient(app) as client:
        schema = client.get("/openapi.json")

    assert schema.status_code == 200
    paths = schema.json()["paths"]
    assert "/cases" in paths
    assert "/kpi" in paths
    assert "/api/v1/auth/login" in paths


def test_ipv6_vite_origin_can_preflight_login():
    async def preflight():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            return await client.options(
                "/api/v1/auth/login",
                headers={
                    "Origin": "http://[::1]:5173",
                    "Access-Control-Request-Method": "POST",
                    "Access-Control-Request-Headers": "content-type",
                },
            )

    response = asyncio.run(preflight())
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://[::1]:5173"
    assert response.headers["access-control-allow-credentials"] == "true"

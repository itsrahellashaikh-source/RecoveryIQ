import asyncio

import httpx
from fastapi.testclient import TestClient

from app.database.supabase_client import (
    close_supabase,
    configure_supabase,
    database_status,
)
from app.main import app


class MockQueryBuilder:
    def __init__(self, error=None):
        self.error = error

    def select(self, *args, **kwargs):
        return self

    def limit(self, *args, **kwargs):
        return self

    def execute(self):
        if self.error:
            raise self.error
        return type("Resp", (), {"data": []})()


class MockSupabaseClient:
    def __init__(self, error=None):
        self.error = error
        self.closed = False

    def table(self, name):
        return MockQueryBuilder(self.error)

    def close(self):
        self.closed = True


def test_health_reports_missing_supabase_without_fallback():
    configure_supabase(None, None)
    with TestClient(app) as client:
        health = client.get("/health")

    assert health.status_code == 200
    assert health.json()["database"] == "not_configured"
    assert health.json()["provider"] == "supabase"


def test_successful_probe_is_reported_as_connected():
    client = MockSupabaseClient()
    status = asyncio.run(database_status(client, object()))
    assert status == "connected"


def test_failed_probe_is_reported_as_unavailable():
    client = MockSupabaseClient(RuntimeError("unreachable"))
    status = asyncio.run(database_status(client, object()))
    assert status == "unavailable"


def test_client_shutdown_closes_client():
    client = MockSupabaseClient()
    asyncio.run(close_supabase(client))
    assert client.closed is True


def test_core_routes_require_supabase_configuration():
    configure_supabase(None, None)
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
    assert "/operations/audit/logs" in paths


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

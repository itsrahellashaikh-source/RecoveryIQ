# RecoverIQ Backend (FastAPI + Supabase)

FastAPI backend for RecoverIQ powered by **Supabase (PostgreSQL)**.

## 1. Database Setup (Supabase)

1. Open your Supabase project's **SQL Editor** and run [`supabase/schema.sql`](supabase/schema.sql) to create all required tables and indexes.
2. Copy `.env.example` to `.env` and set your Supabase credentials:

```text
SUPABASE_URL=https://<your-supabase-project>.supabase.co
SUPABASE_KEY=<your-supabase-service-role-or-api-key>
```

## 2. Run Locally

```powershell
cd backend
pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Startup automatically seeds `Datasets/synthetic_overdue_recovery_150.csv`, the default agent roster, and default `system_settings` **only when `recovery_cases` is empty** and Supabase is connected.

## 3. Core Endpoints

- `GET /health` — Backend and Supabase connectivity status
- `GET /docs` & `GET /openapi.json` — Interactive API documentation
- `POST /api/v1/auth/register-institution`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me`, `PATCH /api/v1/auth/me`, `POST /api/v1/auth/change-password`, `POST /api/v1/auth/logout`
- `GET /cases`, `GET /cases/{case_id}`, `GET /kpi`, `GET /agents`, `POST /import/recovery`
- `/case-management/*` — Search, pagination, status updates, agent assignment, lifecycle, risk & strategy
- `/operations/*` — Agents, field tasks/visits/sync, borrower notes/follow-ups/timeline, promises, escalations, payments, campaigns, audit logs, admin/settings
- `/analytics/*` — Executive overview, distributions, trends, territory analytics, CSV/JSON reports
- `/ai/*` — Sentiment prediction, NLP note classification, rule-based risk & model status/metrics
- `/imports/*` — Dataset preview & ingestion

## 4. Tests

```powershell
cd backend
python -m pytest tests -q
```

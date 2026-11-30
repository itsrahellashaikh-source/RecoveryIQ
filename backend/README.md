# RecoverIQ Backend Foundation

This backend is additive and does not modify the existing React frontend.

## Run locally

```powershell
cd C:\Users\PC\Downloads\RecoveryIQ\backend
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

MongoDB is mandatory. Set `MONGODB_URI` and optionally `MONGODB_DB` before running the API.

## API

- `GET /health`
- `GET /docs`
- `GET /openapi.json`
- `GET /cases`
- `GET /cases/{case_id}`
- `GET /kpi`
- `GET /agents`
- `POST /import/recovery`
- `POST /api/v1/auth/register-institution`
- `POST /api/v1/auth/login`
- `GET /api/v1/auth/me`
- `PATCH /api/v1/auth/me`
- `POST /api/v1/auth/change-password`
- `POST /api/v1/auth/logout`
- `POST /api/v1/auth/forgot-password`

Startup imports `Datasets/synthetic_overdue_recovery_150.csv` only when the recovery-case table is empty.

## Import behavior

- Account ID is unique at the database level.
- Repeated imports report duplicate account IDs.
- Invalid source rows are counted as rejected and never silently discarded.
- Every row remains marked `SYNTHETIC_DEMO`.
- Risk scores are rule-based and explainable, not ML predictions.

## Database

Use MongoDB Atlas or a standalone MongoDB deployment that supports the required transaction mode. No SQLAlchemy or SQLite fallback is provided.

Example:

```text
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>/recoveriq?retryWrites=true&w=majority
MONGODB_DB=recoveriq
```

## Frontend integration

Configure the existing `VITE_API_BASE_URL` environment variable to `http://127.0.0.1:8000` to use these endpoints. Institution registration creates an administrator identity and stores the supplied institution details; registration does not assert legal verification. Password-reset email delivery is unavailable until an email provider is configured, and the endpoint returns an explicit unavailable response rather than claiming an email was sent.

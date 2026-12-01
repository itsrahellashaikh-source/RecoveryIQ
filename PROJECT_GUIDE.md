# RecoverIQ Project Guide

## What this project is

RecoverIQ is a loan-recovery operations portal. It gives a financial institution a workspace to manage overdue accounts, assign work to collection agents, log customer interactions, track payments and promises to pay, run campaigns, and review operational analytics.

The project has two independently runnable applications:

```text
React web application (recoveriq/)  <-->  FastAPI REST API (backend/)  <-->  MongoDB
          browser UI                         business logic                 data store
```

The web application can also run in a browser-only demo mode. Demo mode uses bundled mock data and browser storage, so it does not require the API or MongoDB.

## Technology stack

| Area | Technology | Purpose |
| --- | --- | --- |
| Frontend | React 19 + TypeScript | Component-based web UI with static typing |
| Build/dev server | Vite 8 | Local development server and production build |
| Styling | Tailwind CSS 4, CSS modules/files | Responsive UI styling |
| Client routing | React Router 7 | Public, authentication, and protected application routes |
| Visualizations | Recharts, React Leaflet | Charts, dashboards, and territory/map views |
| UI motion/icons | Framer Motion, Lucide React | Animations and icons |
| Exports | jsPDF, jspdf-autotable, html2canvas | PDF and page/report exports |
| Backend | Python + FastAPI | REST API, validation, auth, business rules |
| ASGI server | Uvicorn | Runs the FastAPI application |
| Database | MongoDB with PyMongo async client | Operational data, sessions, audit events, and model registry |
| Data/ML | Pandas, NumPy, scikit-learn, joblib | Dataset preparation, risk scoring, sentiment models |
| Validation | Pydantic | Request, response, and dataset schema validation |
| Testing | pytest, HTTPX | Backend unit and API/integration tests |

## Repository layout

```text
RecoveryIQ/
├── recoveriq/             # React/Vite frontend
│   ├── src/pages/         # Screens: dashboard, cases, agents, reports, etc.
│   ├── src/services/      # API client, auth, demo-mode behaviour, exports
│   ├── src/components/    # Reusable UI and marketing components
│   ├── src/data/          # Demo/mock datasets
│   └── package.json       # Frontend scripts and dependencies
├── backend/               # FastAPI service
│   ├── app/api/           # HTTP route modules
│   ├── app/services/      # Business logic and data ingestion
│   ├── app/database/      # MongoDB connection and index definitions
│   ├── app/schemas/       # Pydantic data models
│   ├── app/core/          # Authentication and permission controls
│   ├── app/ml/            # NLP, sentiment, risk, and model registry logic
│   ├── artifacts/         # Saved ML model artifacts and registry
│   ├── tests/             # pytest test suite
│   └── requirements.txt   # Python dependencies
├── Datasets/              # CSV source data and data dictionaries
└── PROJECT_GUIDE.md       # This document
```

## Frontend

The React entry point is `recoveriq/src/main.tsx`, which renders the application root. `recoveriq/src/App.tsx` defines the route map and protects operational pages behind a session check.

### Main screens

- Public: landing page, login, and institution registration.
- Case operations: dashboard, cases, case detail, risk analysis, allocation, and agent worklists.
- Collections activity: field territory, digital campaigns, payments, promises to pay, sentiment, and borrower notes.
- Management: analytics, reports, audit logs, agents, and settings.

### Demo mode versus backend mode

During development, demo mode is enabled unless `VITE_DEMO_MODE=false`. A user may log in with any valid email and non-empty password; session metadata and registration details are saved in the browser. Demo passwords are deliberately never stored.

To make the frontend call the FastAPI service, create `recoveriq/.env.local` with:

```env
VITE_DEMO_MODE=false
VITE_API_BASE_URL=http://127.0.0.1:8000
```

The API client uses cookies (`credentials: 'include'`) for backend sessions. The backend CORS configuration must therefore allow the frontend origin.

## Backend

The FastAPI application is created in `backend/app/main.py`. On startup it checks MongoDB availability and creates defined indexes if the database is available. `GET /health` reports one of these database states:

- `connected`: MongoDB was reached successfully.
- `not_configured`: no MongoDB URI is available.
- `unavailable`: MongoDB could not be reached or authenticated.

### Backend layers

- **API routers** receive and return HTTP requests.
- **Schemas** validate request, response, and CSV-record fields using Pydantic.
- **Services** implement case, payment, campaign, reporting, ingestion, risk, and audit behaviours.
- **Database connection** reads `MONGODB_URI` and `MONGODB_DB`, creates an async Mongo client, and enforces useful unique/query indexes.
- **Core security** hashes passwords with PBKDF2-SHA256, issues random session tokens, stores sessions in MongoDB, and accepts either the session cookie or a Bearer token.

### Roles and access

The supported roles are Field Agent, Level-2 Manager, Level-1 Manager, and Executive. Permission checks protect actions such as case reads, assignments, analytics, campaigns, payments, settings, reporting, and audit-log access. The OpenAPI documentation at `/docs` is the authoritative endpoint and payload reference for a running backend.

### API areas

| Area | Base path | Examples |
| --- | --- | --- |
| Health | `/health` | Database and service status |
| Authentication | `/api/v1/auth` | Register institution, login, current profile, password change, logout |
| Recovery | `/cases`, `/kpi`, `/agents`, `/import/recovery` | Recovery records, KPI summary, agent list, compatibility import |
| Case management | `/case-management` | List/detail cases, status, assignment, lifecycle, reassessment, risk, strategy |
| Operations | `/operations` | Borrowers, notes, follow-ups, promises, escalations |
| Agents/field work | `/operations/agents`, `/operations/field` | Agent worklists, recommendations, tasks, check-in/out and sync |
| Payments/campaigns | `/operations/payments`, `/operations/campaigns` | Payment requests, transactions, templates, campaign messages |
| Analytics/reports | `/analytics` | Executive overview, distributions, territory, reports and exports |
| AI | `/ai` | Sentiment, NLP, risk, priority, agent recommendations, model status |
| Data/admin/audit | `/imports`, `/operations/admin`, `/operations/audit` | CSV import, user/settings administration, audit logs |

## Data and analytics

The `Datasets/` folder contains synthetic/sample CSV data for recovery cases, loan applications, credit risk, and sentiment. The ingestion service validates every row, tracks rejections and duplicate identifiers, writes provenance information, and records an import batch. It does not silently discard invalid rows.

Recovery cases use a unique `account_id`; the initial recovery import is intended to mark source records as `SYNTHETIC_DEMO`. The application’s risk results are explainable rule-based scores unless a relevant ML route/model is explicitly used. Saved sentiment model files and their registry are under `backend/artifacts/`.

## Local setup and running

### Prerequisites

- Node.js and npm
- Python with the existing virtual environment, or the ability to create one
- MongoDB Atlas or a compatible standalone MongoDB server for backend mode

### 1. Configure the backend environment

Create or update `backend/.env` without committing credentials. At minimum it needs:

```env
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster-host>/recoveriq?retryWrites=true&w=majority
MONGODB_DB=recoveriq
RECOVERYIQ_CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
SESSION_SECRET=<a-long-random-value>
SESSION_COOKIE_SECURE=false
SESSION_COOKIE_SAMESITE=lax
```

For MongoDB Atlas, allow the machine’s IP address in Atlas network access and URL-encode special characters in the database username or password.

### 2. Start the backend

```powershell
cd C:\Users\PC\Downloads\RecoveryIQ
.\.venv\Scripts\Activate.ps1
cd backend
pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Verify the API and database status in another terminal:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
```

Expect `database` to be `connected` for full backend mode. API documentation is available at `http://127.0.0.1:8000/docs`.

### 3. Start the frontend

In a second terminal:

```powershell
cd C:\Users\PC\Downloads\RecoveryIQ\recoveriq
npm install
npm run dev
```

Open the URL printed by Vite, normally `http://localhost:5173`.

### Frontend scripts

```powershell
npm run dev       # Run the Vite development server
npm run build     # Type-check and create the production build
npm run lint      # Run Oxlint
npm run preview   # Serve the production build locally
```

### Backend tests

With the Python environment activated:

```powershell
cd C:\Users\PC\Downloads\RecoveryIQ\backend
pytest
```

## Typical user flow

1. An institution administrator registers and signs in, or uses demo mode for a local walkthrough.
2. Recovery, credit-risk, loan, and sentiment data can be previewed and imported through protected import endpoints.
3. Managers review dashboard KPIs and risk-ranked cases, then assign agents or field work.
4. Agents update case activity, borrower notes, promises, visits, and payment-related records.
5. Managers create campaigns, monitor delivery, investigate audit logs, and export reports.
6. Analytics and AI routes produce performance, sentiment, risk, priority, and territory information for decision making.

## Production notes

- Do not deploy with `VITE_DEMO_MODE=true` if real backend authentication is required.
- Use HTTPS and set `SESSION_COOKIE_SECURE=true` in production.
- Restrict `RECOVERYIQ_CORS_ORIGINS` to the real web-app origin; do not use an unrestricted wildcard with credentialed cookies.
- Keep `backend/.env` and MongoDB credentials out of source control.
- Treat the bundled datasets and models as demo/development assets unless they have been formally approved for production use.

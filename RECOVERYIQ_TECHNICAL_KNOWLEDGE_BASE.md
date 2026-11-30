# RecoveryIQ — Complete Technical Audit, Architecture & Knowledge Base

**Audit Scope:** Read-only inspection of `c:\Users\PC\Downloads\RecoveryIQ` (`recoveriq/` frontend, `backend/` FastAPI service, `Datasets/`).  
**Verification Standard:** Every technology, endpoint, collection, model, and module below is verified against source files in the repository. Unconfigured or missing capabilities are explicitly marked **`NOT IMPLEMENTED`** or **`NOT CONFIGURED`**.

---

## 1. Project Overview & Problem Statement

### 1.1 What RecoveryIQ Is
**RecoveryIQ** is an enterprise B2B loan recovery intelligence and debt collection management platform built for banks, NBFCs, microfinance institutions, and licensed credit providers. It unifies overdue portfolio monitoring, rule-based explainable risk scoring, case management, field-agent coordination, digital outreach campaigns, promise-to-pay tracking, payment reconciliation, borrower sentiment classification, and audit logging.

### 1.2 Problem Statement
| Challenge | Industry Context | How It Manifests in RecoveryIQ's Domain |
| :--- | :--- | :--- |
| **Manual & fragmented recovery operations** | Institutions often track overdue loans across disconnected spreadsheets and call logs. | RecoveryIQ models a centralised `recovery_cases` collection with a chronological `case_lifecycle` trail. |
| **Inefficient borrower prioritisation** | Static DPD buckets alone miss broken promises and repayment patterns. | Addressed via a deterministic 0–100 `rule-v1` risk engine combining DPD, missed EMIs, broken promises, repayment history, and outstanding ratio. |
| **Delayed high-risk identification** | Critical accounts escalate too late for effective intervention. | Accounts are segmented into `Low`, `Medium`, `High`, and `Critical` tiers with automated strategy recommendations. |
| **Poor agent allocation & territory visibility** | Field workloads become unbalanced across regions. | Addressed via `agents`, `case_assignments`, `field_tasks`, `field_visits`, and Leaflet-based territory views. |
| **Unstructured borrower notes & sentiment** | Field/call notes are hard to aggregate into risk signals. | Addressed via `borrower_notes` with keyword-based categorisation (`nlp.py`) and a baseline sentiment classifier. |
| **Compliance & auditability gaps** | Financial institutions require timestamped evidence of every outreach and settlement step. | Addressed via immutable-style `audit_logs` and role-based permissions (`ROLE_PERMISSIONS`). |

### 1.3 Proposed Solution & Value Proposition
- **Dual Operating Modes**:
  - **Local Demo Mode (`VITE_DEMO_MODE`)**: Runs entirely in the browser using `demoApi.ts`, `SYNTHETIC_DEMO` datasets (`Datasets/synthetic_overdue_recovery_150.csv` / `recoveryDataset.ts`), and `riskEngine.ts` for risk-free evaluation.
  - **Backend-Connected Institutional Mode (`VITE_API_BASE_URL`)**: Connects the React frontend to the FastAPI + MongoDB backend with session-based authentication and role-based access control.
- **Value Proposition**: Centralised case visibility (*"One Case. One Trail. Full Visibility."*), explainable rule-based prioritisation, coordinated digital + field execution, and exportable PDF/CSV audit reporting. *(Note: No production business ROI metrics are claimed or verified in this repository.)*

### 1.4 Target Users & Roles
- **Implemented Roles** (enforced in `backend/app/core/security.py` & `permissions.py`):
  1. `Executive` — Full platform access including `settings:manage`, `users:manage`, `payments:manage`, `campaigns:manage`, `reports:export`, `audit:read`.
  2. `Level-1 Manager` — Case, agent, field-task, promise, escalation, and borrower management, plus `reports:export` and `audit:read`.
  3. `Level-2 Manager` — Operational case, agent, field-task, promise, escalation, and borrower management, plus `reports:read` (without `reports:export`).
  4. `Field Agent` — Scoped access (`cases:read`, `cases:update_own`, `field_tasks:read`, `field_visits:write`, `borrower_notes:read/write`, `promises:create/read`) restricted by `assigned_agent_id` in `access.py`.
- **Proposed / Institutional Personas** (covered in marketing/onboarding copy, mapped to the 4 roles above): Financial institution administrators (`Executive`), collection/operations managers (`Level-1`/`Level-2 Manager`), field recovery officers (`Field Agent`), and analysts/auditors (`analytics:read`, `audit:read`).

---

## 2. Complete Technology Stack

### 2.1 Frontend (`recoveriq/`)
Verified from `recoveriq/package.json` and `recoveriq/src/`:
- **Core**: `react` (`^19.3.1`), `react-dom` (`^19.3.1`), `typescript` (`~7.0.2`), `vite` (`^8.4.0`)
- **Routing**: `react-router-dom` (`^7.18.7`)
- **Styling & Motion**: `tailwindcss` (`^4.3.5`, `@tailwindcss/vite`), `framer-motion` (`^14.14.0`), `lucide-react` (`^1.83.0`), `clsx`, `tailwind-merge`
- **Visualisation & Mapping**: `recharts` (`^3.11.2`), `leaflet` (`^1.9.4`), `react-leaflet` (`^5.0.0`)
- **Reporting & Utilities**: `jspdf` (`^4.2.1`), `jspdf-autotable` (`^5.0.9`), `date-fns` (`^4.4.0`), `fflate` (`^0.8.3`)
- **Linting**: `oxlint` (`^1.94.0`)
- **State & Data Layer**: React hooks (`useState`, `useEffect`, `useMemo`, custom hooks `useAgents`, `useKPI`, `useRecoveryCases`) + `services/api.ts` (fetch with 15s `AbortController` timeout and `credentials: 'include'`) + `services/demoApi.ts` fallback.

### 2.2 Backend (`backend/`)
Verified from `backend/requirements.txt` and `backend/app/`:
- **Framework & Server**: `fastapi` (`>=0.136,<1`), `uvicorn[standard]` (`>=0.49,<1`), `python-multipart`
- **Database Driver**: `pymongo` (`>=4.13,<5`) using `AsyncMongoClient`
- **Data & ML**: `pandas` (`>=3.0,<4`), `numpy` (`>=2.4,<3`), `scikit-learn` (`>=1.9,<2`), `joblib` (`>=1.5,<2`)
- **Testing & Config**: `pytest` (`>=9,<10`), `httpx` (`>=0.28,<1`), `python-dotenv` (`>=1.2,<2`)
- **Middleware**: FastAPI `CORSMiddleware` configured via `RECOVERYIQ_CORS_ORIGINS` (defaulting to Vite dev/preview localhost origins).

### 2.3 Database (MongoDB)
Verified from `backend/app/database/connection.py`:
- **Driver**: `pymongo.AsyncMongoClient` (`serverSelectionTimeoutMS=5000`), configured via `MONGODB_URI` and `MONGODB_DB` (default: `recoveriq`). Supports MongoDB Atlas (`mongodb+srv://`) or standalone MongoDB. No SQLAlchemy or SQLite fallback exists.
- **Indexed Collections (25 collections + `sessions`)**:
  - Core Recovery: `recovery_cases`, `loan_applications`, `borrowers`, `risk_assessments`, `case_lifecycle`, `case_assignments`
  - Operations & Field: `agents`, `field_tasks`, `field_visits`, `sync_operations`, `borrower_notes`, `promises_to_pay`, `escalations`
  - Payments & Campaigns: `payment_requests`, `payment_transactions`, `digital_campaigns`, `message_templates`, `message_logs`
  - Auth, Governance & ML: `users`, `sessions`, `audit_logs`, `system_settings`, `dataset_imports`, `model_registry`, `sentiment_records`, `credit_risk_records`

### 2.4 AI / ML & NLP Implementation Status
| Capability | Implementation | Algorithm / Logic | Dataset / Artifact | Status & Limitations |
| :--- | :--- | :--- | :--- | :--- |
| **Risk Scoring & Prioritisation** | `backend/app/services/risk_service.py` (`rule-v1`) & `recoveriq/src/utils/riskEngine.ts` | Deterministic rule-based 0–100 score: DPD (0–40), Missed EMIs (0–20), Broken Promises (0–20), Repayment History (0–15), Outstanding Ratio (0–5). | Synthetic recovery records (`SYNTHETIC_DEMO`) | **Implemented (Rule-Based)**. Intentionally not an ML prediction. |
| **ML Recovery Risk Classifier** | `backend/app/api/ai.py` (`/ai/models/status`, `/ai/risk/predict`) | — | None | **`NOT IMPLEMENTED`**. Explicitly returns `not_available` / `not_trained_no_verified_recovery_outcome_label`. |
| **Sentiment Classification** | `backend/app/ml/sentiment.py`, `backend/artifacts/registry.json` | `TfidfVectorizer` (1–2 n-grams, max 5000 features) + `LogisticRegression` (`class_weight="balanced"`) | `sentiment_150_rows.csv` (120 train / 30 test; Sentiment140 tweets). Artifact: `generic-sentiment-logistic-v1-*.joblib` | **Implemented (Baseline)**. Verified metrics: Accuracy `0.70`, Macro F1 `0.691`, ROC-AUC `0.76`. Provenance is generic social-media tweets, not borrower audio/text. |
| **Borrower Note NLP** | `backend/app/ml/nlp.py` (`/ai/nlp/analyze`) | Keyword-count category classifier (`job_loss`, `medical`, `cash_flow`, `dispute`, `other`), Devanagari vs. ASCII language detection, stopword-filtered keyword extraction. | Runtime text input | **Implemented (Rule/Keyword-Based)**. |
| **Voice Transcription** | `backend/app/ml/nlp.py` | Returns `{"status": "not_configured", "provider": None, "text": None}` | — | **`NOT CONFIGURED`**. |
| **Agent Recommendation** | `backend/app/services/agent_service.py` (`/ai/agents/recommend`) | Workload/territory-based service matching | MongoDB `agents` & `recovery_cases` | **Implemented (Heuristic/Service)**. |

### 2.5 External Integrations
- **SMS / WhatsApp / Email Gateways**: **`NOT CONFIGURED`** — Campaigns, templates, and message logs are persisted in MongoDB; password-reset email delivery returns an explicit unavailable response when no email provider is configured (`backend/README.md`).
- **Payment Gateway**: **Webhook Reconciliation Implemented (`POST /operations/payments/webhook`)** with HMAC signature verification (`verify_webhook_signature`), but live external gateway credentials are **`NOT CONFIGURED`** by default.
- **Maps & Geolocation**: **Implemented (Frontend)** via `leaflet` + `react-leaflet` in `Territory.tsx`; field check-in/checkout endpoints accept coordinates in `field_operations.py`.
- **External AI APIs (OpenAI/Gemini)**: **`NOT IMPLEMENTED`**. All NLP/ML runs locally via `scikit-learn` or deterministic Python/TypeScript rules.

---

## 3. System Architecture Diagrams

### A. High-Level System Architecture
```mermaid
flowchart LR
  UI["React 19 + TypeScript Frontend (Vite)"]
  API["API Service Layer (api.ts / demoApi.ts)"]
  BE["FastAPI Backend (app/main.py)"]
  AUTH["Session Auth & RBAC (security.py / permissions.py)"]
  OPS["Recovery & Operations Services"]
  ML["Rule Risk Engine (rule-v1) & Sklearn Sentiment (joblib)"]
  DB[("MongoDB (AsyncMongoClient)")]

  UI --> API
  API -- "VITE_API_BASE_URL (credentials: include)" --> BE
  API -. "VITE_DEMO_MODE fallback" .-> UI
  BE --> AUTH
  BE --> OPS
  BE --> ML
  AUTH --> DB
  OPS --> DB
  ML --> DB
```

### B. Frontend Architecture
```mermaid
flowchart TD
  ENTRY["main.tsx -> App.tsx (BrowserRouter)"]
  PUB["Public Routes: / (Landing), /login (Login), /register (Register)"]
  GUARD["ProtectedRoute (getCurrentSession / DemoMode check)"]
  LAYOUT["AppLayout (Sidebar + TopNav + Outlet)"]
  PAGES["17 Protected Pages (/dashboard .. /settings)"]
  HOOKS["Hooks: useKPI, useRecoveryCases, useAgents"]
  SVC["Services: authService.ts, api.ts, demoApi.ts, pageExport.ts"]

  ENTRY --> PUB
  ENTRY --> GUARD --> LAYOUT --> PAGES
  PAGES --> HOOKS --> SVC
  PAGES --> SVC
```

### C. Backend Architecture
```mermaid
flowchart TD
  MAIN["FastAPI App (CORS + Lifespan index check)"]
  ROUTERS["14 APIRouters (auth, recovery, case_management, ai, analytics_reports, operations/*)"]
  DEPS["Dependencies: get_current_user + require_permission + access.py"]
  SVC["Services Layer (risk, case, agent, field, borrower, promise, payment, campaign, audit, report, analytics)"]
  ML["ML Layer (sentiment.py, nlp.py, registry.py, artifacts/*.joblib)"]
  CONN["connection.py (AsyncMongoClient + INDEX_DEFINITIONS)"]

  MAIN --> ROUTERS --> DEPS --> SVC
  ROUTERS --> ML
  SVC --> CONN
```

### D. Database Architecture (MongoDB Document References)
*MongoDB is document-oriented; relationships use string IDs (`account_id`, `borrower_id`, `agent_id`, `user_id`) rather than relational foreign keys.*
```mermaid
erDiagram
  users ||--o{ sessions : "user_id"
  borrowers ||--o{ recovery_cases : "borrower_id"
  agents ||--o{ recovery_cases : "assigned_agent_id"
  recovery_cases ||--o{ risk_assessments : "account_id"
  recovery_cases ||--o{ case_lifecycle : "account_id"
  recovery_cases ||--o{ field_tasks : "account_id"
  recovery_cases ||--o{ borrower_notes : "account_id"
  recovery_cases ||--o{ promises_to_pay : "account_id"
  recovery_cases ||--o{ payment_requests : "account_id"
  payment_requests ||--o{ payment_transactions : "transaction_reference"
  digital_campaigns ||--o{ message_logs : "campaign_id"
```

### E. Authentication Architecture
```mermaid
flowchart LR
  L["POST /api/v1/auth/login"] --> V["Verify PBKDF2-SHA256 Hash (120k iters)"]
  V --> S["Insert Opaque Token in db.sessions (1h or 30d TTL)"]
  S --> C["Set recoveriq_session Cookie / Bearer Token"]
  C --> G["get_current_user() Validates Session & Active Role"]
  G --> R["require_permission() + ensure_*_access()"]
```

### F. AI / ML Data Flow
```mermaid
flowchart LR
  D1["sentiment_150_rows.csv"] --> P["clean_text + train_test_split (80/20, seed=42)"]
  P --> T["TfidfVectorizer + LogisticRegression"]
  T --> A["joblib Artifact + registry.json"]
  A --> I["POST /ai/sentiment/predict"]
  D2["Recovery Case Document"] --> R["rule-v1 assess_risk() (Deterministic)"]
  R --> W["Priority Ranking & Strategy Recommendation"]
```
*Missing Stage*: Supervised ML recovery-outcome prediction is **`NOT IMPLEMENTED`** due to the absence of independent verified recovery outcome labels in the supplied datasets.

### G. Borrower Recovery Lifecycle
```mermaid
flowchart LR
  IN["1. CSV / API Ingestion (Implemented)"] --> RA["2. Rule-v1 Risk Assessment (Implemented)"]
  RA --> CC["3. Recovery Case & Priority Queue (Implemented)"]
  CC --> AL["4. Agent Allocation (Implemented)"]
  AL --> EX["5. Field Visit / Digital Campaign (Implemented; Gateways Simulated)"]
  EX --> PT["6. Promise-to-Pay & Escalation (Implemented)"]
  PT --> PY["7. Payment Request & Webhook (Implemented)"]
  PY --> AU["8. Analytics, Reports & Audit Logs (Implemented)"]
```

---

## 4. Complete Frontend Module Verification

All 16 expected product modules (plus `CaseDetail` and the 3 public marketing/auth pages) are present in `recoveriq/src/pages/` and wired in `recoveriq/src/App.tsx`:

| # | Expected Module | Route | Page Component | Verification Status |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Executive Overview | `/dashboard` | `Dashboard.tsx` | **Implemented** (KPIs, Recharts trends, demo/API backed) |
| 2 | Recovery Cases | `/cases`, `/cases/:caseId` | `Cases.tsx`, `CaseDetail.tsx` | **Implemented** (filtering, pagination, lifecycle & reassessment) |
| 3 | AI Risk Intelligence | `/risk-analysis` | `RiskAnalysis.tsx` | **Implemented** (rule-v1 factor breakdown & recommendations) |
| 4 | Agent Operations | `/agents` | `Agents.tsx` | **Implemented** (agent roster, performance, status management) |
| 5 | Case Allocation | `/allocation` | `Allocation.tsx` | **Implemented** (case-to-agent assignment) |
| 6 | Field Worklist | `/agent/worklist` | `AgentWorklist.tsx` | **Implemented** (agent-scoped tasks & field check-in/out) |
| 7 | Territory Map | `/territory` | `Territory.tsx` | **Implemented** (Leaflet map visualisation) |
| 8 | Digital Campaigns | `/digital-campaigns` | `DigitalCampaigns.tsx` | **Implemented** (templates, campaign creation, simulated delivery) |
| 9 | Payments | `/payments` | `Payments.tsx` | **Implemented** (payment requests & transaction tracking) |
| 10 | Promise-to-Pay | `/promises` | `Promises.tsx` | **Implemented** (PTP tracking & broken-promise detection) |
| 11 | Sentiment Intelligence | `/sentiment` | `Sentiment.tsx` | **Implemented** (sentiment distribution & `/ai/sentiment/predict`) |
| 12 | Borrower Notes | `/borrower-notes` | `BorrowerNotes.tsx` | **Implemented** (multilingual notes, NLP keyword/category analysis) |
| 13 | Analytics | `/analytics` | `Analytics.tsx` | **Implemented** (portfolio, DPD, promise, and campaign charts) |
| 14 | Reports | `/reports` | `Reports.tsx` | **Implemented** (`jspdf` / `jspdf-autotable` PDF & CSV exports) |
| 15 | Audit Logs | `/audit-logs` | `AuditLogs.tsx` | **Implemented** (timestamped operational audit trail) |
| 16 | Settings | `/settings` | `Settings.tsx` | **Implemented** (institution profile, dataset import, system settings) |

---

## 5. Verification Results, Limitations & Roadmap

### 5.1 Observed Build & Test Results
- **Frontend Production Build** (`cd recoveriq && npm run build`): **Passed** (`tsc -b && vite build`, exit code `0`).
- **Backend Test Suite** (`cd backend && ..\.venv\Scripts\python.exe -m pytest -q`): **90 passed, 3 failed, 8 warnings** in `41.84s`:
  - `test_batch5_audit.py::test_database_unavailable_routes_return_503` & `test_recovery_api.py::test_core_routes_require_mongodb_configuration`: Returned `401 Unauthorized` instead of `503` because `get_current_user` dependency ran before the route handler's database check.
  - `test_recovery_api.py::test_health_reports_missing_mongodb_without_fallback`: Returned `database: "unavailable"` rather than `"not_configured"` due to local environment TLS/Atlas ping behaviour during test execution.
  - `sklearn` `InconsistentVersionWarning`: Pickled sentiment model (`1.9.0`) loaded under `scikit-learn 1.9.1`.

### 5.2 Key Limitations
1. **No Supervised ML Risk Model**: Risk scoring is deterministic (`rule-v1`) because supplied datasets lack verified independent recovery outcome labels.
2. **Generic Sentiment Training Data**: The active logistic regression model is trained on 150 Sentiment140 social-media tweets (`accuracy: 0.70`), not domain-specific borrower transcripts.
3. **External Gateways Unconfigured**: Voice-to-text transcription, transactional email delivery (password reset), and live SMS/WhatsApp/payment gateway credentials are not configured out of the box.

### 5.3 Future Development Roadmap
1. **Domain-Specific ML**: Collect verified post-outreach recovery outcomes and borrower interaction transcripts to train calibrated recovery-probability and domain-adapted sentiment models (and re-export `.joblib` artifacts under the active `scikit-learn` version).
2. **External Provider Adapters**: Wire production SMTP/SendGrid, WhatsApp/SMS, Speech-to-Text, and payment gateway adapters behind existing service interfaces.
3. **Auth/DB Test Alignment**: Align FastAPI dependency ordering so `/cases` and `/kpi` return consistent `503` vs `401` responses when MongoDB is unconfigured, and isolate `.env` loading during `pytest` runs.

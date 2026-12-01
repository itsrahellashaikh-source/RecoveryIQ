-- RecoverIQ Supabase / PostgreSQL Schema
-- Run this script in the Supabase SQL Editor (or via Supabase CLI / migrations)
-- before starting the FastAPI backend against your Supabase project.

-- 1. Authentication & Sessions
CREATE TABLE IF NOT EXISTS public.users (
    user_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    role TEXT NOT NULL DEFAULT 'Field Agent',
    agent_id TEXT,
    phone TEXT NOT NULL DEFAULT '',
    designation TEXT NOT NULL DEFAULT '',
    avatar TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    account_status TEXT NOT NULL DEFAULT 'active',
    institution JSONB NOT NULL DEFAULT '{}'::jsonb,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_account_status ON public.users (account_status, is_active);

CREATE TABLE IF NOT EXISTS public.sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON public.sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON public.sessions (expires_at);

-- 2. Agents & Recovery Cases
CREATE TABLE IF NOT EXISTS public.agents (
    agent_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    territory TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Active',
    availability TEXT NOT NULL DEFAULT 'Available',
    branch TEXT,
    joining_date TEXT,
    experience_years INTEGER NOT NULL DEFAULT 0,
    performance_score INTEGER NOT NULL DEFAULT 0,
    assigned_cases JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.recovery_cases (
    account_id TEXT PRIMARY KEY,
    borrower_id TEXT NOT NULL,
    loan_amount BIGINT NOT NULL DEFAULT 0,
    outstanding_amount BIGINT NOT NULL DEFAULT 0,
    emi_amount BIGINT NOT NULL DEFAULT 0,
    missed_emi_count INTEGER NOT NULL DEFAULT 0,
    days_past_due INTEGER NOT NULL DEFAULT 0,
    last_payment_date TEXT,
    repayment_history TEXT NOT NULL,
    previous_promises INTEGER NOT NULL DEFAULT 0,
    broken_promises INTEGER NOT NULL DEFAULT 0,
    city TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT '',
    pincode TEXT NOT NULL DEFAULT '',
    recovery_status TEXT NOT NULL DEFAULT 'Overdue',
    recovered_amount BIGINT NOT NULL DEFAULT 0,
    assigned_agent_id TEXT,
    preferred_contact_channel TEXT NOT NULL DEFAULT 'Phone Call',
    communication_consent BOOLEAN NOT NULL DEFAULT TRUE,
    record_type TEXT NOT NULL DEFAULT 'SYNTHETIC_DEMO',
    provenance JSONB,
    import_batch_id TEXT,
    batch_id TEXT,
    source_row_type TEXT,
    source_hash TEXT,
    imported_at TIMESTAMPTZ,
    risk_assessment JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recovery_cases_borrower_id ON public.recovery_cases (borrower_id);
CREATE INDEX IF NOT EXISTS idx_recovery_cases_agent_id ON public.recovery_cases (assigned_agent_id);
CREATE INDEX IF NOT EXISTS idx_recovery_cases_status ON public.recovery_cases (recovery_status);
CREATE INDEX IF NOT EXISTS idx_recovery_cases_dpd ON public.recovery_cases (days_past_due DESC);

CREATE TABLE IF NOT EXISTS public.dataset_imports (
    batch_id TEXT PRIMARY KEY,
    dataset_name TEXT NOT NULL,
    collection_name TEXT,
    source_row_count INTEGER NOT NULL DEFAULT 0,
    source_rows INTEGER NOT NULL DEFAULT 0,
    inserted_count INTEGER NOT NULL DEFAULT 0,
    duplicate_count INTEGER NOT NULL DEFAULT 0,
    rejected_count INTEGER NOT NULL DEFAULT 0,
    quality_report JSONB,
    rejected_rows JSONB,
    status TEXT NOT NULL DEFAULT 'completed',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Case Lifecycle, Assignments, Risk & Escalations
CREATE TABLE IF NOT EXISTS public.case_lifecycle (
    event_id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    previous_value TEXT,
    new_value TEXT,
    reason TEXT,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_case_lifecycle_account_id ON public.case_lifecycle (account_id, timestamp DESC);

CREATE TABLE IF NOT EXISTS public.case_assignments (
    assignment_id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    previous_agent_id TEXT,
    assigned_agent_id TEXT NOT NULL,
    reason TEXT,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.risk_assessments (
    assessment_id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    assessment JSONB NOT NULL DEFAULT '{}'::jsonb,
    engine_version TEXT NOT NULL,
    assessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.escalations (
    escalation_id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    escalated_to_role TEXT,
    level INTEGER,
    status TEXT NOT NULL DEFAULT 'Open',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_escalations_account_id ON public.escalations (account_id);

-- 4. Borrowers, Notes & Follow-ups
CREATE TABLE IF NOT EXISTS public.borrowers (
    borrower_id TEXT PRIMARY KEY,
    preferred_language TEXT NOT NULL DEFAULT 'English',
    contact_phone_masked TEXT,
    contact_email_masked TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.borrower_notes (
    note_id TEXT PRIMARY KEY,
    borrower_id TEXT NOT NULL,
    account_id TEXT NOT NULL,
    agent_id TEXT,
    agent_name TEXT,
    language TEXT NOT NULL DEFAULT 'English',
    category TEXT NOT NULL DEFAULT 'Other',
    non_payment_reason TEXT,
    original_statement TEXT NOT NULL,
    translated_statement TEXT,
    promised_payment_date TIMESTAMPTZ,
    follow_up_reminder_at TIMESTAMPTZ,
    follow_up_date TIMESTAMPTZ,
    priority TEXT NOT NULL DEFAULT 'Medium',
    status TEXT NOT NULL DEFAULT 'Open',
    remarks TEXT,
    recording JSONB,
    history JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_borrower_notes_account ON public.borrower_notes (account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_borrower_notes_borrower ON public.borrower_notes (borrower_id);

CREATE TABLE IF NOT EXISTS public.borrower_follow_ups (
    follow_up_id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    borrower_id TEXT NOT NULL,
    note_id TEXT,
    follow_up_date TIMESTAMPTZ NOT NULL,
    follow_up_type TEXT NOT NULL DEFAULT 'Phone Call',
    assigned_agent_id TEXT,
    priority TEXT NOT NULL DEFAULT 'Medium',
    remarks TEXT,
    status TEXT NOT NULL DEFAULT 'Pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Promises & Payments
CREATE TABLE IF NOT EXISTS public.promises_to_pay (
    promise_id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    borrower_id TEXT NOT NULL,
    promised_amount DOUBLE PRECISION NOT NULL,
    promised_date TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending',
    source TEXT NOT NULL,
    agent_id TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_promises_account ON public.promises_to_pay (account_id);
CREATE INDEX IF NOT EXISTS idx_promises_status ON public.promises_to_pay (status, promised_date);

CREATE TABLE IF NOT EXISTS public.payment_requests (
    payment_request_id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    borrower_id TEXT NOT NULL,
    amount DOUBLE PRECISION NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    idempotency_key TEXT UNIQUE NOT NULL,
    provider_reference TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending',
    is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payment_transactions (
    transaction_id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    borrower_id TEXT NOT NULL,
    payment_request_id TEXT NOT NULL,
    transaction_reference TEXT UNIQUE NOT NULL,
    amount DOUBLE PRECISION NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL DEFAULT 'Pending',
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
    provider_event_id TEXT,
    agent_id TEXT,
    paid_at TIMESTAMPTZ,
    payment_date TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_tx_account ON public.payment_transactions (account_id);

-- 6. Digital Campaigns & Messaging
CREATE TABLE IF NOT EXISTS public.message_templates (
    template_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    channel TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.digital_campaigns (
    campaign_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    channel TEXT NOT NULL,
    template_id TEXT,
    template_body TEXT,
    description TEXT,
    target_account_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    eligible_account_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    scheduled_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'Scheduled',
    paused_from_status TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.message_logs (
    message_id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL,
    account_id TEXT NOT NULL,
    channel TEXT NOT NULL,
    delivery_state TEXT NOT NULL DEFAULT 'queued',
    provider_message_id TEXT,
    retry_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (campaign_id, account_id)
);

-- 7. Field Operations & Offline Sync
CREATE TABLE IF NOT EXISTS public.field_tasks (
    task_id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    agent_id TEXT NOT NULL,
    task_type TEXT NOT NULL DEFAULT 'Field Visit',
    scheduled_at TIMESTAMPTZ NOT NULL,
    instructions TEXT,
    status TEXT NOT NULL DEFAULT 'Scheduled',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.field_visits (
    visit_id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    account_id TEXT NOT NULL,
    agent_id TEXT,
    status TEXT NOT NULL DEFAULT 'Checked In',
    outcome TEXT,
    check_in JSONB,
    check_out JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sync_operations (
    operation_id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Analytics Events, Audit Logs & System Settings
CREATE TABLE IF NOT EXISTS public.recovery_events (
    event_id TEXT PRIMARY KEY,
    case_id TEXT,
    account_id TEXT NOT NULL,
    event_date TIMESTAMPTZ NOT NULL,
    recovery_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
    previous_outstanding DOUBLE PRECISION NOT NULL DEFAULT 0,
    new_outstanding DOUBLE PRECISION NOT NULL DEFAULT 0,
    recovery_status TEXT,
    agent_id TEXT,
    data_source TEXT,
    record_type TEXT
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
    audit_id TEXT PRIMARY KEY,
    actor_id TEXT,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    entity TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    correlation_id TEXT,
    change_summary JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON public.audit_logs (timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs (entity, entity_id);

CREATE TABLE IF NOT EXISTS public.system_settings (
    key TEXT PRIMARY KEY,
    value JSONB,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Dataset Ingestion Tables
CREATE TABLE IF NOT EXISTS public.loan_applications (
    application_id TEXT PRIMARY KEY,
    application_date TEXT NOT NULL,
    age INTEGER NOT NULL,
    annual_income BIGINT NOT NULL,
    employment_years INTEGER NOT NULL,
    home_ownership TEXT NOT NULL,
    purpose TEXT NOT NULL,
    loan_amount BIGINT NOT NULL,
    term_months INTEGER NOT NULL,
    credit_score INTEGER NOT NULL,
    dti_pct DOUBLE PRECISION NOT NULL,
    decision TEXT NOT NULL,
    interest_rate DOUBLE PRECISION,
    monthly_payment DOUBLE PRECISION,
    loan_status TEXT,
    record_type TEXT NOT NULL,
    index DOUBLE PRECISION,
    provenance JSONB,
    batch_id TEXT,
    source_row_type TEXT,
    imported_at TIMESTAMPTZ,
    source_hash TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.credit_risk_records (
    source_hash TEXT PRIMARY KEY,
    "Age" INTEGER NOT NULL,
    "Income" DOUBLE PRECISION,
    "LoanAmount" DOUBLE PRECISION NOT NULL,
    "CreditScore" DOUBLE PRECISION,
    "YearsExperience" INTEGER NOT NULL,
    "Gender" TEXT NOT NULL,
    "Education" TEXT,
    "City" TEXT NOT NULL,
    "EmploymentType" TEXT NOT NULL,
    "LoanApproved" INTEGER NOT NULL,
    provenance JSONB,
    batch_id TEXT,
    source_row_type TEXT,
    imported_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sentiment_records (
    tweet_id TEXT PRIMARY KEY,
    sentiment INTEGER NOT NULL,
    date TEXT NOT NULL,
    query TEXT NOT NULL,
    "user" TEXT NOT NULL,
    text TEXT NOT NULL,
    provenance JSONB,
    batch_id TEXT,
    source_row_type TEXT,
    imported_at TIMESTAMPTZ,
    source_hash TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Enable Row Level Security (backend uses server-side service/secret key; public anon access is denied by default)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recovery_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dataset_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.case_lifecycle ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.case_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.risk_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escalations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.borrowers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.borrower_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.borrower_follow_ups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promises_to_pay ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.digital_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.field_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.field_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recovery_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_risk_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sentiment_records ENABLE ROW LEVEL SECURITY;

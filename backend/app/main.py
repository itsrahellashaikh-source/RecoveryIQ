from contextlib import asynccontextmanager
from datetime import datetime, timezone
import logging
import os
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.database.supabase_client import close_supabase, database_status, get_database
from app.services.ingestion_service import import_overdue_recovery_csv
from app.api.recovery import router as recovery_router
from app.api.auth import router as auth_router
from app.api.imports import router as imports_router
from app.api.case_management import router as case_management_router
from app.api.agents_operations import router as agents_operations_router
from app.api.field_operations import router as field_operations_router
from app.api.borrower_operations import router as borrower_operations_router
from app.api.promise_operations import router as promise_operations_router
from app.api.payment_operations import router as payment_operations_router
from app.api.campaign_operations import router as campaign_operations_router
from app.api.audit_operations import router as audit_operations_router
from app.api.admin_operations import router as admin_operations_router
from app.api.ai import router as ai_router
from app.api.analytics_reports import router as analytics_reports_router


logger = logging.getLogger(__name__)


async def _seed_initial_data_if_empty() -> None:
    db = get_database()
    if db is None:
        return
    try:
        if os.getenv("RECOVERYIQ_SEED_DEMO_DATA", "false").lower() in {"1", "true", "yes"}:
            case_count = await db.recovery_cases.count_documents({})
            if case_count == 0:
                csv_path = Path(__file__).resolve().parents[2] / "Datasets" / "synthetic_overdue_recovery_150.csv"
                if csv_path.is_file():
                    summary = await import_overdue_recovery_csv(db, csv_path)
                    logger.info(
                        "Seeded %s synthetic recovery cases into Supabase (batch %s).",
                        summary.get("inserted_count", 0),
                        summary.get("batch_id"),
                    )
        defaults = {"quiet_hours": True, "escalation_threshold_dpd": 90}
        now = datetime.now(timezone.utc)
        for key, value in defaults.items():
            existing = await db.system_settings.find_one({"key": key})
            if not existing:
                await db.system_settings.update_one(
                    {"key": key},
                    {"$set": {"key": key, "value": value, "updated_at": now}},
                    upsert=True,
                )
    except Exception as exc:
        logger.warning("Startup Supabase seeding skipped: %s", exc)


@asynccontextmanager
async def lifespan(application: FastAPI):
    try:
        status = await database_status()
        if status == "connected":
            logger.info("Connected to Supabase database.")
            await _seed_initial_data_if_empty()
        elif status == "not_configured":
            logger.warning("Supabase is not configured; set SUPABASE_URL and SUPABASE_KEY in backend/.env.")
        else:
            logger.error("Supabase connection unavailable; verify SUPABASE_URL, SUPABASE_KEY, and that backend/supabase/schema.sql has been applied.")
        yield
    finally:
        await close_supabase()


app = FastAPI(
    title="RecoverIQ Backend",
    version="0.1.0",
    lifespan=lifespan,
)

CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "RECOVERYIQ_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://[::1]:5173,"
        "http://localhost:4173,http://127.0.0.1:4173,http://[::1]:4173",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(recovery_router)
app.include_router(auth_router)
app.include_router(imports_router)
app.include_router(case_management_router)
app.include_router(agents_operations_router)
app.include_router(field_operations_router)
app.include_router(borrower_operations_router)
app.include_router(promise_operations_router)
app.include_router(payment_operations_router)
app.include_router(campaign_operations_router)
app.include_router(audit_operations_router)
app.include_router(admin_operations_router)
app.include_router(ai_router)
app.include_router(analytics_reports_router)


@app.get("/health")
async def health():
    database = await database_status()
    return {
        "status": "ok" if database == "connected" else "degraded",
        "database": database,
        "provider": "supabase",
        "version": "0.1.0",
    }

from contextlib import asynccontextmanager
import logging
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.database.connection import MONGODB_DB, close_mongodb, database_status, ensure_indexes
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


@asynccontextmanager
async def lifespan(application: FastAPI):
    try:
        status = await database_status()
        if status == "connected":
            logger.info("Connected to MongoDB database '%s'.", MONGODB_DB)
            await ensure_indexes()
        elif status == "not_configured":
            logger.warning("MongoDB is not configured; database-backed endpoints will be unavailable.")
        else:
            logger.error("MongoDB connection failed; check the URI, Atlas network access, and database credentials.")
        yield
    finally:
        await close_mongodb()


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
        "version": "0.1.0",
    }

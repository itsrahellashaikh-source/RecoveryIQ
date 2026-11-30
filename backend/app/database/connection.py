import os
import logging
from pathlib import Path
from dataclasses import dataclass

from pymongo import AsyncMongoClient
from pymongo.errors import ServerSelectionTimeoutError
from dotenv import load_dotenv


logger = logging.getLogger(__name__)

BACKEND_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(BACKEND_ENV_FILE)


MONGODB_URI = os.getenv("MONGODB_URI")
MONGODB_DB = os.getenv("MONGODB_DB", "recoveriq")

client: AsyncMongoClient | None = None
database = None


@dataclass(frozen=True)
class IndexDefinition:
    collection: str
    keys: str | list[tuple[str, int]]
    name: str
    unique: bool = False


INDEX_DEFINITIONS: tuple[IndexDefinition, ...] = (
    IndexDefinition("recovery_cases", "account_id", "uq_recovery_account_id", unique=True),
    IndexDefinition("recovery_cases", "borrower_id", "idx_recovery_borrower_id"),
    IndexDefinition("recovery_cases", "assigned_agent_id", "idx_recovery_assigned_agent_id"),
    IndexDefinition("recovery_cases", "days_past_due", "idx_recovery_dpd"),
    IndexDefinition("recovery_cases", "recovery_status", "idx_recovery_status"),
    IndexDefinition("recovery_cases", "created_at", "idx_recovery_created_at"),
    IndexDefinition("recovery_cases", [("recovery_status", 1), ("days_past_due", -1)], "idx_recovery_status_dpd"),
    IndexDefinition("loan_applications", "application_id", "uq_loan_application_id", unique=True),
    IndexDefinition("sentiment_records", "tweet_id", "uq_sentiment_tweet_id", unique=True),
    IndexDefinition("credit_risk_records", "source_hash", "uq_credit_risk_source_hash", unique=True),
    IndexDefinition("users", "email", "uq_user_email", unique=True),
    IndexDefinition("agents", "agent_id", "uq_agent_id", unique=True),
    IndexDefinition("risk_assessments", "account_id", "idx_risk_assessment_account_id"),
    IndexDefinition("risk_assessments", [("account_id", 1), ("assessed_at", -1)], "idx_risk_account_assessed_at"),
    IndexDefinition("case_lifecycle", "account_id", "idx_case_lifecycle_account_id"),
    IndexDefinition("case_lifecycle", "timestamp", "idx_case_lifecycle_timestamp"),
    IndexDefinition("case_assignments", "account_id", "idx_case_assignment_account_id"),
    IndexDefinition("case_assignments", "assigned_agent_id", "idx_case_assignment_agent_id"),
    IndexDefinition("dataset_imports", "batch_id", "uq_dataset_import_batch_id", unique=True),
    IndexDefinition("borrowers", "borrower_id", "uq_borrower_id", unique=True),
    IndexDefinition("field_tasks", "account_id", "idx_field_task_account_id"),
    IndexDefinition("field_tasks", [("agent_id", 1), ("status", 1), ("scheduled_at", 1)], "idx_field_task_agent_status"),
    IndexDefinition("field_visits", "visit_id", "uq_field_visit_id", unique=True),
    IndexDefinition("field_visits", "account_id", "idx_field_visit_account_id"),
    IndexDefinition("sync_operations", "operation_id", "uq_sync_operation_id", unique=True),
    IndexDefinition("borrower_notes", "account_id", "idx_borrower_note_account_id"),
    IndexDefinition("borrower_notes", "borrower_id", "idx_borrower_note_borrower_id"),
    IndexDefinition("promises_to_pay", "promise_id", "uq_promise_id", unique=True),
    IndexDefinition("promises_to_pay", [("account_id", 1), ("promised_date", 1)], "idx_promise_account_due"),
    IndexDefinition("escalations", "account_id", "idx_escalation_account_id"),
    IndexDefinition("payment_requests", "idempotency_key", "uq_payment_request_idempotency_key", unique=True),
    IndexDefinition("payment_transactions", "transaction_reference", "uq_payment_transaction_reference", unique=True),
    IndexDefinition("payment_transactions", "account_id", "idx_payment_transaction_account_id"),
    IndexDefinition("digital_campaigns", "campaign_id", "uq_campaign_id", unique=True),
    IndexDefinition("message_templates", "template_id", "uq_message_template_id", unique=True),
    IndexDefinition("message_logs", [("campaign_id", 1), ("account_id", 1)], "uq_campaign_account_message", unique=True),
    IndexDefinition("audit_logs", "timestamp", "idx_audit_timestamp"),
    IndexDefinition("system_settings", "key", "uq_system_setting_key", unique=True),
    IndexDefinition("model_registry", "model_id", "uq_model_id", unique=True),
    IndexDefinition("model_registry", [("model_type", 1), ("status", 1)], "idx_model_type_status"),
)


def configure_mongodb(uri: str | None = None, db_name: str | None = None) -> tuple[AsyncMongoClient | None, object | None]:
    global MONGODB_URI, MONGODB_DB, client, database

    resolved_uri = uri if uri is not None else MONGODB_URI
    resolved_db_name = db_name if db_name is not None else MONGODB_DB

    if not resolved_uri:
        client = None
        database = None
        MONGODB_URI = None
        MONGODB_DB = resolved_db_name
        return client, database

    MONGODB_URI = resolved_uri
    MONGODB_DB = resolved_db_name
    client = AsyncMongoClient(resolved_uri, serverSelectionTimeoutMS=5000)
    database = client[resolved_db_name]
    return client, database


async def ensure_indexes(db=None, definitions: tuple[IndexDefinition, ...] = INDEX_DEFINITIONS) -> None:
    target_db = db if db is not None else database
    if target_db is None:
        return

    for definition in definitions:
        collection = getattr(target_db, definition.collection)
        await collection.create_index(
            definition.keys,
            name=definition.name,
            unique=definition.unique,
        )


async def database_status(db_client=None, db=None) -> str:
    target_client = db_client if db_client is not None else client
    target_db = db if db is not None else database
    if target_client is None or target_db is None:
        return "not_configured"
    try:
        await target_client.admin.command("ping")
        return "connected"
    except ServerSelectionTimeoutError as exc:
        message = str(exc).lower()
        if "ssl handshake failed" in message or "tls" in message:
            logger.error("MongoDB ping failed during TLS negotiation; check Atlas availability and network TLS inspection.")
        else:
            logger.error("MongoDB ping timed out while selecting a server; check Atlas availability and network access.")
        return "unavailable"
    except Exception as exc:
        logger.error("MongoDB ping failed with an unexpected error (%s).", type(exc).__name__)
        return "unavailable"


async def close_mongodb(db_client=None) -> None:
    global client, database
    target_client = db_client if db_client is not None else client
    if target_client is not None:
        await target_client.close()
    if db_client is None:
        client = None
        database = None


configure_mongodb()

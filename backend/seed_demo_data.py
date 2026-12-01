"""Safe, idempotent synthetic demo-data seeder for RecoverIQ (Supabase).

Populates 5 synthetic agents, 10 synthetic borrowers, and 10 fictional
recovery cases across multiple statuses, risk levels, cities, and balances so
Recovery Cases, Case Details, Risk Assessment, and Razorpay Test Mode payments
can be demonstrated without modifying or deleting any existing real data.

Usage (from backend/):
    python seed_demo_data.py
"""

from __future__ import annotations

import asyncio
from datetime import date, datetime, timedelta, timezone
import sys
from uuid import uuid4

from app.database.supabase_client import database_status, get_database
from app.services.ingestion_service import AGENT_SEED
from app.services.risk_service import assess_risk


DEMO_BORROWERS: list[dict] = [
    {"borrower_id": "DEMO-BOR-001", "preferred_language": "Hindi", "contact_phone_masked": "+91 90000 00001", "contact_email_masked": "demo.borrower01@synthetic.recoveriq.test"},
    {"borrower_id": "DEMO-BOR-002", "preferred_language": "Marathi", "contact_phone_masked": "+91 90000 00002", "contact_email_masked": "demo.borrower02@synthetic.recoveriq.test"},
    {"borrower_id": "DEMO-BOR-003", "preferred_language": "English", "contact_phone_masked": "+91 90000 00003", "contact_email_masked": "demo.borrower03@synthetic.recoveriq.test"},
    {"borrower_id": "DEMO-BOR-004", "preferred_language": "English", "contact_phone_masked": "+91 90000 00004", "contact_email_masked": "demo.borrower04@synthetic.recoveriq.test"},
    {"borrower_id": "DEMO-BOR-005", "preferred_language": "Hindi", "contact_phone_masked": "+91 90000 00005", "contact_email_masked": "demo.borrower05@synthetic.recoveriq.test"},
    {"borrower_id": "DEMO-BOR-006", "preferred_language": "Hindi", "contact_phone_masked": "+91 90000 00006", "contact_email_masked": "demo.borrower06@synthetic.recoveriq.test"},
    {"borrower_id": "DEMO-BOR-007", "preferred_language": "English", "contact_phone_masked": "+91 90000 00007", "contact_email_masked": "demo.borrower07@synthetic.recoveriq.test"},
    {"borrower_id": "DEMO-BOR-008", "preferred_language": "Marathi", "contact_phone_masked": "+91 90000 00008", "contact_email_masked": "demo.borrower08@synthetic.recoveriq.test"},
    {"borrower_id": "DEMO-BOR-009", "preferred_language": "English", "contact_phone_masked": "+91 90000 00009", "contact_email_masked": "demo.borrower09@synthetic.recoveriq.test"},
    {"borrower_id": "DEMO-BOR-010", "preferred_language": "Hindi", "contact_phone_masked": "+91 90000 00010", "contact_email_masked": "demo.borrower10@synthetic.recoveriq.test"},
]


def _build_demo_cases(reference_date: date) -> list[dict]:
    """Return 10 completely fictional recovery cases covering all statuses and risk levels."""
    specs = [
        {
            "account_id": "DEMO-REC-001",
            "borrower_id": "DEMO-BOR-001",
            "loan_amount": 250000,
            "outstanding_amount": 165000,
            "emi_amount": 12500,
            "missed_emi_count": 4,
            "days_past_due": 72,
            "repayment_history": "Occasional late payments",
            "previous_promises": 2,
            "broken_promises": 1,
            "city": "Jaipur",
            "state": "Rajasthan",
            "pincode": "302001",
            "recovery_status": "Overdue",
            "recovered_amount": 0,
            "assigned_agent_id": "AGENT-001",
            "preferred_contact_channel": "Phone Call",
        },
        {
            "account_id": "DEMO-REC-002",
            "borrower_id": "DEMO-BOR-002",
            "loan_amount": 180000,
            "outstanding_amount": 78000,
            "emi_amount": 8200,
            "missed_emi_count": 2,
            "days_past_due": 28,
            "repayment_history": "Regular payments; recent delay",
            "previous_promises": 2,
            "broken_promises": 0,
            "city": "Pune",
            "state": "Maharashtra",
            "pincode": "411001",
            "recovery_status": "Promise to Pay",
            "recovered_amount": 0,
            "assigned_agent_id": "AGENT-002",
            "preferred_contact_channel": "WhatsApp",
        },
        {
            "account_id": "DEMO-REC-003",
            "borrower_id": "DEMO-BOR-003",
            "loan_amount": 400000,
            "outstanding_amount": 340000,
            "emi_amount": 18500,
            "missed_emi_count": 6,
            "days_past_due": 138,
            "repayment_history": "Repeated delinquency",
            "previous_promises": 3,
            "broken_promises": 3,
            "city": "Surat",
            "state": "Gujarat",
            "pincode": "395003",
            "recovery_status": "Escalated",
            "recovered_amount": 0,
            "assigned_agent_id": "AGENT-003",
            "preferred_contact_channel": "Phone Call",
        },
        {
            "account_id": "DEMO-REC-004",
            "borrower_id": "DEMO-BOR-004",
            "loan_amount": 300000,
            "outstanding_amount": 112000,
            "emi_amount": 14000,
            "missed_emi_count": 2,
            "days_past_due": 42,
            "repayment_history": "Occasional late payments",
            "previous_promises": 3,
            "broken_promises": 1,
            "city": "Bengaluru",
            "state": "Karnataka",
            "pincode": "560001",
            "recovery_status": "Partially Recovered",
            "recovered_amount": 88000,
            "assigned_agent_id": "AGENT-004",
            "preferred_contact_channel": "Email",
        },
        {
            "account_id": "DEMO-REC-005",
            "borrower_id": "DEMO-BOR-005",
            "loan_amount": 120000,
            "outstanding_amount": 24000,
            "emi_amount": 5500,
            "missed_emi_count": 1,
            "days_past_due": 14,
            "repayment_history": "Previously consistent; recent missed EMI",
            "previous_promises": 1,
            "broken_promises": 0,
            "city": "Indore",
            "state": "Madhya Pradesh",
            "pincode": "452001",
            "recovery_status": "Overdue",
            "recovered_amount": 0,
            "assigned_agent_id": "AGENT-001",
            "preferred_contact_channel": "SMS",
        },
        {
            "account_id": "DEMO-REC-006",
            "borrower_id": "DEMO-BOR-006",
            "loan_amount": 500000,
            "outstanding_amount": 425000,
            "emi_amount": 24000,
            "missed_emi_count": 5,
            "days_past_due": 115,
            "repayment_history": "Multiple missed payments",
            "previous_promises": 3,
            "broken_promises": 2,
            "city": "Delhi",
            "state": "Delhi",
            "pincode": "110001",
            "recovery_status": "Escalated",
            "recovered_amount": 0,
            "assigned_agent_id": "AGENT-005",
            "preferred_contact_channel": "Phone Call",
        },
        {
            "account_id": "DEMO-REC-007",
            "borrower_id": "DEMO-BOR-007",
            "loan_amount": 200000,
            "outstanding_amount": 132000,
            "emi_amount": 9800,
            "missed_emi_count": 3,
            "days_past_due": 55,
            "repayment_history": "Irregular repayment pattern",
            "previous_promises": 2,
            "broken_promises": 1,
            "city": "Ahmedabad",
            "state": "Gujarat",
            "pincode": "380001",
            "recovery_status": "Promise to Pay",
            "recovered_amount": 0,
            "assigned_agent_id": "AGENT-003",
            "preferred_contact_channel": "WhatsApp",
        },
        {
            "account_id": "DEMO-REC-008",
            "borrower_id": "DEMO-BOR-008",
            "loan_amount": 350000,
            "outstanding_amount": 195000,
            "emi_amount": 16500,
            "missed_emi_count": 3,
            "days_past_due": 84,
            "repayment_history": "Occasional late payments",
            "previous_promises": 2,
            "broken_promises": 1,
            "city": "Mumbai",
            "state": "Maharashtra",
            "pincode": "400001",
            "recovery_status": "Partially Recovered",
            "recovered_amount": 65000,
            "assigned_agent_id": "AGENT-002",
            "preferred_contact_channel": "Phone Call",
        },
        {
            "account_id": "DEMO-REC-009",
            "borrower_id": "DEMO-BOR-009",
            "loan_amount": 150000,
            "outstanding_amount": 68000,
            "emi_amount": 6400,
            "missed_emi_count": 2,
            "days_past_due": 35,
            "repayment_history": "Regular payments; recent delay",
            "previous_promises": 1,
            "broken_promises": 0,
            "city": "Kochi",
            "state": "Kerala",
            "pincode": "682001",
            "recovery_status": "Overdue",
            "recovered_amount": 0,
            "assigned_agent_id": "AGENT-004",
            "preferred_contact_channel": "Email",
        },
        {
            "account_id": "DEMO-REC-010",
            "borrower_id": "DEMO-BOR-010",
            "loan_amount": 90000,
            "outstanding_amount": 0,
            "emi_amount": 4500,
            "missed_emi_count": 0,
            "days_past_due": 0,
            "repayment_history": "Previously consistent; recent missed EMI",
            "previous_promises": 1,
            "broken_promises": 0,
            "city": "Udaipur",
            "state": "Rajasthan",
            "pincode": "313001",
            "recovery_status": "Resolved",
            "recovered_amount": 90000,
            "assigned_agent_id": "AGENT-001",
            "preferred_contact_channel": "SMS",
        },
    ]

    cases: list[dict] = []
    for item in specs:
        last_payment = (reference_date - timedelta(days=item["days_past_due"])).isoformat()
        cases.append({**item, "last_payment_date": last_payment})
    return cases


async def seed_demo_data() -> dict[str, int]:
    """Insert synthetic demo agents, borrowers, and recovery cases without touching existing rows."""
    db = get_database()
    status = await database_status(db=db)
    if db is None or status != "connected":
        raise RuntimeError(f"Supabase database is not ready (status={status}). Check backend/.env.")

    now = datetime.now(timezone.utc)
    today = now.date()

    agents_inserted = 0
    agents_skipped = 0
    for agent_id in ("AGENT-001", "AGENT-002", "AGENT-003", "AGENT-004", "AGENT-005"):
        if await db.agents.find_one({"agent_id": agent_id}):
            agents_skipped += 1
            continue
        name, territory, performance_score = AGENT_SEED[agent_id]
        slug = name.lower().replace(" ", ".")
        await db.agents.insert_one(
            {
                "agent_id": agent_id,
                "name": name,
                "email": f"{slug}@synthetic.recoveriq.test",
                "phone": f"+91-9000000{agent_id[-3:]}",
                "territory": territory,
                "status": "Active",
                "availability": "Available",
                "branch": territory.split("/")[0].strip(),
                "joining_date": "2024-04-01",
                "experience_years": 4,
                "performance_score": performance_score,
                "assigned_cases": [],
                "created_at": now,
                "updated_at": now,
            }
        )
        agents_inserted += 1

    borrowers_inserted = 0
    borrowers_skipped = 0
    for borrower in DEMO_BORROWERS:
        if await db.borrowers.find_one({"borrower_id": borrower["borrower_id"]}):
            borrowers_skipped += 1
            continue
        await db.borrowers.insert_one({**borrower, "created_at": now, "updated_at": now})
        borrowers_inserted += 1

    cases_inserted = 0
    cases_skipped = 0
    newly_assigned: dict[str, list[str]] = {}

    for spec in _build_demo_cases(today):
        account_id = spec["account_id"]
        if await db.recovery_cases.find_one({"account_id": account_id}):
            cases_skipped += 1
            continue

        assessment = assess_risk(spec, as_of=today)
        assessment_doc = {k: v for k, v in assessment.items() if k != "calculated_dpd"}
        document = {
            **spec,
            "communication_consent": True,
            "record_type": "SYNTHETIC_DEMO",
            "provenance": {"source": "seed_demo_data.py", "synthetic": True},
            "import_batch_id": "DEMO-SEED-V1",
            "batch_id": "DEMO-SEED-V1",
            "source_row_type": "SYNTHETIC_DEMO",
            "imported_at": now,
            "risk_assessment": assessment_doc,
            "created_at": now,
            "updated_at": now,
        }
        await db.recovery_cases.insert_one(document)
        await db.case_lifecycle.insert_one(
            {
                "event_id": str(uuid4()),
                "account_id": account_id,
                "event_type": "Case Seeded",
                "previous_value": None,
                "new_value": spec["recovery_status"],
                "reason": "Synthetic demo case loaded for exploration and Razorpay Test Mode testing",
                "timestamp": now,
            }
        )
        cases_inserted += 1
        agent_id = spec.get("assigned_agent_id")
        if agent_id:
            newly_assigned.setdefault(agent_id, []).append(account_id)

    for agent_id, new_case_ids in newly_assigned.items():
        agent = await db.agents.find_one({"agent_id": agent_id})
        if not agent:
            continue
        existing_cases = list(agent.get("assigned_cases") or [])
        merged_cases = existing_cases + [cid for cid in new_case_ids if cid not in existing_cases]
        await db.agents.update_one(
            {"agent_id": agent_id},
            {"$set": {"assigned_cases": merged_cases, "updated_at": now}},
        )

    return {
        "agents_inserted": agents_inserted,
        "agents_skipped": agents_skipped,
        "borrowers_inserted": borrowers_inserted,
        "borrowers_skipped": borrowers_skipped,
        "cases_inserted": cases_inserted,
        "cases_skipped": cases_skipped,
    }


async def _main() -> int:
    summary = await seed_demo_data()
    print(
        "Demo seed summary: "
        f"cases inserted={summary['cases_inserted']} skipped={summary['cases_skipped']}, "
        f"borrowers inserted={summary['borrowers_inserted']} skipped={summary['borrowers_skipped']}, "
        f"agents inserted={summary['agents_inserted']} skipped={summary['agents_skipped']}"
    )
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(asyncio.run(_main()))
    except Exception as exc:
        print(f"Error seeding demo data: {exc}", file=sys.stderr)
        raise SystemExit(1)

import csv
from datetime import date, datetime, timezone
from pathlib import Path
from uuid import uuid4

from app.database.supabase_client import DuplicateRecordError

from app.services.risk_service import assess_risk


AGENT_SEED = {
    "AGENT-001": ("Rahul Sharma", "Rajasthan / MP", 88),
    "AGENT-002": ("Priya Verma", "Maharashtra", 92),
    "AGENT-003": ("Amit Kumar", "Delhi", 79),
    "AGENT-004": ("Sneha Nair", "Karnataka / Gujarat", 85),
    "AGENT-005": ("Deepak Patel", "Tamil Nadu", 74),
    "AGENT-006": ("Kavya Reddy", "Gujarat / Rajasthan", 83),
    "AGENT-007": ("Suresh Joshi", "Rajasthan", 91),
    "AGENT-008": ("Meera Singh", "West Bengal / Telangana", 87),
    "AGENT-009": ("Arjun Bhatt", "Tamil Nadu / Maharashtra", 72),
    "AGENT-010": ("Pooja Desai", "MP / Delhi", 80),
    "AGENT-011": ("Vikram Rao", "Delhi / Karnataka", 86),
    "AGENT-012": ("Ananya Kapoor", "MP / Telangana", 78),
    "AGENT-013": ("Ravi Chandra", "Maharashtra", 84),
    "AGENT-014": ("Sonal Mehta", "UP / West Bengal", 82),
    "AGENT-015": ("Nikhil Gupta", "Multi-region", 71),
}


def compute_risk(case: dict) -> dict:
    score = 0
    factors = []
    dpd = case["days_past_due"]
    if dpd == 0:
        dpd_points = 0
    elif dpd <= 30:
        dpd_points = 15
    elif dpd <= 60:
        dpd_points = 25
    elif dpd <= 90:
        dpd_points = 32
    elif dpd <= 180:
        dpd_points = 38
    else:
        dpd_points = 40
    score += dpd_points
    if dpd_points >= 32:
        factors.append(f"Days past due: {dpd}")

    missed_points = min(case["missed_emi_count"] * 3, 20)
    score += missed_points
    if missed_points >= 15:
        factors.append(f"Missed EMIs: {case['missed_emi_count']}")

    if case["previous_promises"] > 0:
        promise_points = round(case["broken_promises"] / case["previous_promises"] * 20)
        score += promise_points
        if promise_points >= 8:
            factors.append(f"Broken promises: {case['broken_promises']} of {case['previous_promises']}")

    history_points = {
        "Previously consistent; recent missed EMI": 5,
        "Regular payments; recent delay": 7,
        "Occasional late payments": 10,
        "Multiple missed payments": 13,
        "Irregular repayment pattern": 12,
        "Repeated delinquency": 15,
    }.get(case["repayment_history"], 8)
    score += history_points
    if history_points >= 13:
        factors.append(f"Repayment history: {case['repayment_history']}")

    if case["loan_amount"] > 0:
        ratio = case["outstanding_amount"] / case["loan_amount"]
        if ratio > 0.8:
            score += 5
            factors.append(f"Outstanding ratio: {ratio:.0%}")
        elif ratio > 0.5:
            score += 3
        elif ratio > 0.2:
            score += 1

    score = min(max(score, 0), 100)
    category = "Low" if score <= 25 else "Medium" if score <= 50 else "High" if score <= 75 else "Critical"
    return {
        "score": score,
        "category": category,
        "engine_version": "rule-v1",
        "explanation": "; ".join(factors) if factors else "No major risk factors from available fields",
    }


async def import_overdue_recovery_csv(db, csv_path: Path) -> dict:
    batch_id = str(uuid4())
    now = datetime.now(timezone.utc)
    inserted = duplicate = rejected = 0

    for agent_id, (name, territory, performance_score) in AGENT_SEED.items():
        await db.agents.update_one(
            {"agent_id": agent_id},
            {"$set": {
                "name": name,
                "email": f"{name.lower().replace(' ', '.')}@recoveriq.demo",
                "phone": f"+91 98765 000{int(agent_id[-3:]):02d}",
                "territory": territory,
                "status": "On Leave" if agent_id == "AGENT-009" else "Active",
                "experience_years": 5,
                "performance_score": performance_score,
                "assigned_cases": [],
                "updated_at": now,
            },
            "$setOnInsert": {"created_at": now},
        }, upsert=True)

    with csv_path.open("r", encoding="utf-8", newline="") as source:
        reader = csv.DictReader(source)
        required = {
            "account_id", "borrower_id", "loan_amount", "outstanding_amount", "emi_amount",
            "missed_emi_count", "days_past_due", "last_payment_date", "repayment_history",
            "previous_promises", "broken_promises", "city", "state", "pincode",
            "recovery_status", "recovered_amount", "assigned_agent_id",
            "preferred_contact_channel", "record_type",
        }
        missing_columns = required.difference(reader.fieldnames or [])
        if missing_columns:
            raise ValueError(f"Missing required columns: {sorted(missing_columns)}")

        source_row_count = 0
        for row in reader:
            source_row_count += 1
            try:
                account_id = row["account_id"].strip()
                if not account_id:
                    raise ValueError("account_id is required")
                if await db.recovery_cases.find_one({"account_id": account_id}, {"_id": 1}):
                    duplicate += 1
                    continue

                last_payment = date.fromisoformat(row["last_payment_date"]).isoformat() if row["last_payment_date"] else None
                previous_promises = int(row["previous_promises"])
                broken_promises = int(row["broken_promises"])
                if broken_promises > previous_promises:
                    raise ValueError("broken_promises cannot exceed previous_promises")

                case = {
                    "account_id": account_id,
                    "borrower_id": row["borrower_id"].strip(),
                    "loan_amount": int(row["loan_amount"]),
                    "outstanding_amount": int(row["outstanding_amount"]),
                    "emi_amount": int(row["emi_amount"]),
                    "missed_emi_count": int(row["missed_emi_count"]),
                    "days_past_due": int(row["days_past_due"]),
                    "last_payment_date": last_payment,
                    "repayment_history": row["repayment_history"].strip(),
                    "previous_promises": previous_promises,
                    "broken_promises": broken_promises,
                    "city": row["city"].strip(),
                    "state": row["state"].strip(),
                    "pincode": row["pincode"].strip(),
                    "recovery_status": row["recovery_status"].strip(),
                    "recovered_amount": int(row["recovered_amount"]),
                    "assigned_agent_id": row["assigned_agent_id"].strip() or None,
                    "preferred_contact_channel": row["preferred_contact_channel"].strip(),
                    "communication_consent": True,
                    "record_type": row["record_type"].strip() or "SYNTHETIC_DEMO",
                    "provenance": "synthetic_overdue_recovery_150.csv",
                    "import_batch_id": batch_id,
                    "risk_assessment": assess_risk({
                        "account_id": account_id,
                        "loan_amount": int(row["loan_amount"]),
                        "outstanding_amount": int(row["outstanding_amount"]),
                        "days_past_due": int(row["days_past_due"]),
                        "missed_emi_count": int(row["missed_emi_count"]),
                        "previous_promises": previous_promises,
                        "broken_promises": broken_promises,
                        "repayment_history": row["repayment_history"].strip(),
                        "last_payment_date": last_payment,
                    }),
                    "created_at": now,
                    "updated_at": now,
                }
                try:
                    await db.recovery_cases.insert_one(case)
                    inserted += 1
                except DuplicateRecordError:
                    duplicate += 1
            except Exception:
                rejected += 1

    for agent_id in AGENT_SEED:
        assigned = await db.recovery_cases.find({"assigned_agent_id": agent_id}, {"account_id": 1}).to_list(length=None)
        await db.agents.update_one(
            {"agent_id": agent_id},
            {"$set": {"assigned_cases": [item["account_id"] for item in assigned], "updated_at": now}},
        )

    import_document = {
        "batch_id": batch_id,
        "dataset_name": "synthetic_overdue_recovery_150.csv",
        "source_row_count": source_row_count,
        "inserted_count": inserted,
        "duplicate_count": duplicate,
        "rejected_count": rejected,
        "status": "completed",
        "created_at": now,
    }
    await db.dataset_imports.update_one(
        {"batch_id": batch_id},
        {"$set": import_document},
        upsert=True,
    )

    return {
        "batch_id": batch_id,
        "dataset_name": "synthetic_overdue_recovery_150.csv",
        "source_row_count": source_row_count,
        "inserted_count": inserted,
        "duplicate_count": duplicate,
        "rejected_count": rejected,
    }

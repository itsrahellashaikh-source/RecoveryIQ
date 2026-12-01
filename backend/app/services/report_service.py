import csv
import io
from datetime import datetime, timezone


def date_bounds(date_from: datetime | None, date_to: datetime | None) -> dict:
    bounds = {}
    if date_from:
        bounds["$gte"] = date_from
    if date_to:
        bounds["$lte"] = date_to
    return bounds


async def build_report(db, report_type: str, date_from: datetime | None = None, date_to: datetime | None = None) -> dict:
    if report_type == "recovery":
        query = {}
        if date_from or date_to:
            bounds = {}
            if date_from:
                bounds["$gte"] = date_from
            if date_to:
                bounds["$lte"] = date_to
            query["created_at"] = bounds
        cases = await db.recovery_cases.find(query).to_list(length=None)
        records = [{
            "account_id": c.get("account_id"), "borrower_id": c.get("borrower_id"),
            "loan_amount": c.get("loan_amount", 0), "outstanding_amount": c.get("outstanding_amount", 0),
            "recovered_amount": c.get("recovered_amount", 0), "days_past_due": c.get("days_past_due", 0),
            "recovery_status": c.get("recovery_status"), "city": c.get("city"), "state": c.get("state"),
            "record_type": c.get("record_type"),
        } for c in cases]
        totals = {
            "loan_amount": sum(r["loan_amount"] for r in records),
            "outstanding_amount": sum(r["outstanding_amount"] for r in records),
            "recovered_amount": sum(r["recovered_amount"] for r in records),
        }
    elif report_type == "agent":
        agents = await db.agents.find({}).to_list(length=None)
        case_query = {"created_at": date_bounds(date_from, date_to)} if date_from or date_to else {}
        cases = await db.recovery_cases.find(case_query).to_list(length=None)
        records = []
        for agent in agents:
            agent_cases = [c for c in cases if c.get("assigned_agent_id") == agent.get("agent_id")]
            records.append({
                "agent_id": agent.get("agent_id"), "name": agent.get("name"),
                "territory": agent.get("territory"), "assigned_cases": len(agent_cases),
                "resolved_cases": sum(c.get("recovery_status") == "Resolved" for c in agent_cases),
                "recovered_amount": sum(c.get("recovered_amount", 0) or 0 for c in agent_cases),
                "recorded_performance_score": agent.get("performance_score"),
            })
        totals = {"agents": len(records), "assigned_cases": sum(r["assigned_cases"] for r in records)}
    elif report_type == "payment":
        payment_query = {"created_at": date_bounds(date_from, date_to)} if date_from or date_to else {}
        transactions = await db.payment_transactions.find(payment_query).to_list(length=None)
        records = [{
            "transaction_reference": t.get("transaction_reference"), "account_id": t.get("account_id"),
            "amount": t.get("amount", 0), "status": t.get("status"), "verified": t.get("verified", False),
            "is_simulated": t.get("is_simulated", False),
        } for t in transactions]
        totals = {"transaction_count": len(records), "amount": sum(r["amount"] for r in records), "verified_count": sum(r["verified"] for r in records)}
    elif report_type == "promise":
        promise_query = {"created_at": date_bounds(date_from, date_to)} if date_from or date_to else {}
        promises = await db.promises_to_pay.find(promise_query).to_list(length=None)
        records = [{"promise_id": p.get("promise_id"), "account_id": p.get("account_id"), "promised_amount": p.get("promised_amount", 0), "promised_date": str(p.get("promised_date")), "status": p.get("status"), "source": p.get("source")} for p in promises]
        totals = {"promise_count": len(records), "promised_amount": sum(r["promised_amount"] for r in records)}
    elif report_type == "campaign":
        campaign_query = {"scheduled_at": date_bounds(date_from, date_to)} if date_from or date_to else {}
        campaigns = await db.digital_campaigns.find(campaign_query).to_list(length=None)
        records = [{"campaign_id": c.get("campaign_id"), "name": c.get("name"), "channel": c.get("channel"), "status": c.get("status"), "eligible_account_count": len(c.get("eligible_account_ids", []))} for c in campaigns]
        totals = {"campaign_count": len(records), "eligible_account_count": sum(r["eligible_account_count"] for r in records)}
    elif report_type == "risk":
        risk_query = {"created_at": date_bounds(date_from, date_to)} if date_from or date_to else {}
        cases = await db.recovery_cases.find(risk_query).to_list(length=None)
        groups = {}
        for c in cases:
            category = (c.get("risk_assessment") or {}).get("category", "Unknown")
            groups.setdefault(category, {"risk_category": category, "count": 0, "outstanding_amount": 0})
            groups[category]["count"] += 1
            groups[category]["outstanding_amount"] += int(c.get("outstanding_amount", 0) or 0)
        records = list(groups.values())
        totals = {"risk_category_count": len(records), "account_count": sum(r["count"] for r in records)}
    elif report_type == "territory":
        territory_query = {"created_at": date_bounds(date_from, date_to)} if date_from or date_to else {}
        cases = await db.recovery_cases.find(territory_query).to_list(length=None)
        groups = {}
        for c in cases:
            name = c.get("city") or "Unspecified"
            groups.setdefault(name, {"territory": name, "count": 0, "outstanding_amount": 0, "recovered_amount": 0})
            groups[name]["count"] += 1
            groups[name]["outstanding_amount"] += int(c.get("outstanding_amount", 0) or 0)
            groups[name]["recovered_amount"] += int(c.get("recovered_amount", 0) or 0)
        records = list(groups.values())
        totals = {"territory_count": len(records), "account_count": sum(r["count"] for r in records)}
    else:
        raise ValueError("Unsupported report type")

    return {
        "report_type": report_type,
        "record_count": len(records),
        "totals": totals,
        "records": records,
        "generated_at": datetime.now(timezone.utc),
    }


def csv_export(report: dict) -> tuple[str, str]:
    records = report["records"]
    output = io.StringIO(newline="")
    empty_headers = {
        "recovery": ["account_id", "borrower_id", "loan_amount", "outstanding_amount", "recovered_amount", "days_past_due", "recovery_status", "city", "state", "record_type"],
        "agent": ["agent_id", "name", "territory", "assigned_cases", "resolved_cases", "recovered_amount", "recorded_performance_score"],
        "payment": ["transaction_reference", "account_id", "amount", "status", "verified", "is_simulated"],
        "promise": ["promise_id", "account_id", "promised_amount", "promised_date", "status", "source"],
        "campaign": ["campaign_id", "name", "channel", "status", "eligible_account_count"],
        "risk": ["risk_category", "count", "outstanding_amount"],
        "territory": ["territory", "count", "outstanding_amount", "recovered_amount"],
    }
    fieldnames = list(records[0].keys()) if records else empty_headers.get(report["report_type"], ["report_type", "record_count", "totals"])
    writer = csv.DictWriter(output, fieldnames=fieldnames, extrasaction="ignore")
    writer.writeheader()
    for record in records:
        writer.writerow(record)
    # Empty exports contain only the report-specific header row.
    return output.getvalue(), "text/csv"

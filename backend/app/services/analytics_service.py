from datetime import datetime, timezone
from collections import Counter


def dpd_bucket(dpd: int) -> str:
    dpd = int(dpd or 0)
    if dpd == 0:
        return "Current"
    if dpd <= 30:
        return "1-30 DPD"
    if dpd <= 60:
        return "31-60 DPD"
    if dpd <= 90:
        return "61-90 DPD"
    if dpd <= 180:
        return "91-180 DPD"
    return "180+ DPD"


def validate_date_range(date_from: datetime | None, date_to: datetime | None) -> None:
    if date_from and date_to and date_from > date_to:
        raise ValueError("date_from cannot be after date_to")


def date_filter(date_from: datetime | None, date_to: datetime | None, field: str = "created_at") -> dict:
    if not date_from and not date_to:
        return {}
    query = {}
    bounds = {}
    if date_from:
        bounds["$gte"] = date_from
    if date_to:
        bounds["$lte"] = date_to
    query[field] = bounds
    return query


async def executive_overview(db, date_from: datetime | None = None, date_to: datetime | None = None) -> dict:
    case_query = date_filter(date_from, date_to, "created_at")
    cases = await db.recovery_cases.find(case_query).to_list(length=None)
    total_outstanding = sum(int(c.get("outstanding_amount", 0) or 0) for c in cases)
    total_recovered = sum(int(c.get("recovered_amount", 0) or 0) for c in cases)
    total_loan = sum(int(c.get("loan_amount", 0) or 0) for c in cases)

    status_counts = Counter(c.get("recovery_status", "Unknown") for c in cases)
    risk_counts = Counter((c.get("risk_assessment") or {}).get("category", "Unknown") for c in cases)
    dpd_counts = Counter(dpd_bucket(c.get("days_past_due", 0)) for c in cases)

    promises = await db.promises_to_pay.find({}).to_list(length=None)
    promise_counts = Counter(p.get("status", "Unknown") for p in promises)

    agents = await db.agents.find({}).to_list(length=None)
    workload = {}
    for agent in agents:
        agent_id = agent.get("agent_id")
        count = sum(c.get("assigned_agent_id") == agent_id for c in cases)
        if agent_id:
            workload[agent_id] = count

    payments = await db.payment_requests.find({}).to_list(length=None)
    pending_payments = sum(p.get("status") == "Pending" for p in payments)

    messages = await db.message_logs.find({}).to_list(length=None)
    delivery = Counter(m.get("delivery_state", "unknown") for m in messages)

    return {
        "total_recovery_cases": len(cases),
        "total_outstanding_amount": total_outstanding,
        "total_recovered_amount": total_recovered,
        "recovery_rate": (total_recovered / total_loan * 100) if total_loan > 0 else None,
        "recovery_status": dict(status_counts),
        "risk_category": dict(risk_counts),
        "dpd_distribution": dict(dpd_counts),
        "high_priority_cases": sum((c.get("risk_assessment") or {}).get("category") in {"High", "Critical"} for c in cases),
        "promise_to_pay_status": dict(promise_counts),
        "agent_workload": workload,
        "pending_payment_requests": pending_payments,
        "campaign_delivery_status": dict(delivery),
        "metadata": {
            "data_source": "synthetic_overdue_recovery_150.csv" if cases and all(c.get("record_type") == "SYNTHETIC_DEMO" for c in cases) else "mixed_or_not_verified",
            "synthetic_demo": bool(cases and all(c.get("record_type") == "SYNTHETIC_DEMO" for c in cases)),
            "record_count": len(cases),
            "recovery_rate_supported": total_loan > 0,
            "calculated_at": datetime.now(timezone.utc).isoformat(),
        },
    }


async def territory_analytics(db, territory_type: str) -> dict:
    field = {"city": "city", "state": "state", "pincode": "pincode"}.get(territory_type)
    if not field:
        raise ValueError("Unsupported territory type")

    cases = await db.recovery_cases.find({}).to_list(length=None)
    grouped = {}
    for case in cases:
        name = case.get(field)
        if name in (None, ""):
            continue
        name = str(name)
        item = grouped.setdefault(name, {"name": name, "count": 0, "outstanding_amount": 0, "recovered_amount": 0, "risk_distribution": {}, "agent_ids": set(), "assigned_cases": 0, "unassigned": 0})
        item["count"] += 1
        item["outstanding_amount"] += int(case.get("outstanding_amount", 0) or 0)
        item["recovered_amount"] += int(case.get("recovered_amount", 0) or 0)
        risk = (case.get("risk_assessment") or {}).get("category", "Unknown")
        item["risk_distribution"][risk] = item["risk_distribution"].get(risk, 0) + 1
        agent_id = case.get("assigned_agent_id")
        if agent_id:
            item["agent_ids"].add(agent_id)
            item["assigned_cases"] += 1
        else:
            item["unassigned"] += 1

    items = []
    for name, item in sorted(grouped.items(), key=lambda pair: pair[0]):
        item["agent_workload"] = len(item.pop("agent_ids"))
        items.append(item)

    return {"territory_type": territory_type, "items": items, "location_available": bool(items)}


async def risk_distribution(db) -> list[dict]:
    cases = await db.recovery_cases.find({}).to_list(length=None)
    counts = Counter((c.get("risk_assessment") or {}).get("category", "Unknown") for c in cases)
    return [{"name": name, "count": count} for name, count in counts.items()]


async def recovery_performance_over_time(db, date_from: datetime | None = None, date_to: datetime | None = None, period: str = "monthly") -> list[dict]:
    def period_key(value: datetime) -> str:
        if period == "daily":
            return value.strftime("%Y-%m-%d")
        if period == "weekly":
            return value.strftime("%Y-W%W")
        return value.strftime("%Y-%m")

    def period_label(value: datetime) -> str:
        if period == "daily":
            return value.strftime("%Y-%m-%d")
        if period == "weekly":
            return value.strftime("%Y-W%W")
        return value.strftime("%Y-%m")
    transactions = await db.payment_transactions.find({
        "status": {"$in": ["Successful", "Succeeded", "Verified"]},
        "verified": True,
    }).to_list(length=None)
    if transactions:
        groups = {}
        for transaction in transactions:
            value = transaction.get("paid_at") or transaction.get("created_at") or transaction.get("payment_date")
            if not value:
                continue
            try:
                event_date = datetime.fromisoformat(str(value).replace("Z", "+00:00")) if not isinstance(value, datetime) else value
            except (TypeError, ValueError):
                continue
            if date_from and event_date < date_from:
                continue
            if date_to and event_date > date_to:
                continue
            date_key = event_date.strftime("%Y-%m-%d")
            period_name = period_key(event_date)
            item = groups.setdefault(period_name, {
                "name": period_name,
                "date": period_label(event_date),
                "recovered_amount": 0,
                "outstanding_amount": 0,
                "recovery_event_count": 0,
                "data_source": "actual_payment_transactions",
                "synthetic_demo": False,
            })
            item["recovered_amount"] += int(transaction.get("amount", 0) or 0)
            item["recovery_event_count"] += 1
        cases = await db.recovery_cases.find({}).to_list(length=None)
        total_outstanding = sum(int(case.get("outstanding_amount", 0) or 0) for case in cases)
        for item in groups.values():
            item["outstanding_amount"] = total_outstanding
            item["recovery_rate"] = round(item["recovered_amount"] / sum(int(case.get("loan_amount", 0) or 0) for case in cases) * 100, 2) if sum(int(case.get("loan_amount", 0) or 0) for case in cases) else None
        return [groups[key] for key in sorted(groups)]

    cases = await db.recovery_cases.find({}).to_list(length=None)
    synthetic_cases = [case for case in cases if case.get("record_type") == "SYNTHETIC_DEMO"]
    if not synthetic_cases:
        return []

    recovery_events = getattr(db, "recovery_events", None)
    if recovery_events is None:
        groups = {}
        for case in synthetic_cases:
            value = case.get("last_payment_date")
            if not value:
                continue
            month = str(value)[:7]
            item = groups.setdefault(month, {
                "name": month,
                "count": 0,
                "recovered_amount": 0,
                "outstanding_amount": 0,
            })
            item["count"] += 1
            item["recovered_amount"] += int(case.get("recovered_amount", 0) or 0)
            item["outstanding_amount"] += int(case.get("outstanding_amount", 0) or 0)
        return [groups[key] for key in sorted(groups)]

    now = datetime.now(timezone.utc)
    events = []
    for account_index, case in enumerate(synthetic_cases):
        recovered = max(0, int(case.get("recovered_amount", 0) or 0))
        outstanding = max(0, int(case.get("outstanding_amount", 0) or 0))
        if recovered <= 0:
            continue
        monthly_amount = max(1, recovered // 6)
        remaining_recovered = recovered
        previous_outstanding = outstanding + recovered
        for month_index in range(6):
            amount = remaining_recovered if month_index == 5 else monthly_amount
            amount = min(amount, remaining_recovered)
            if amount <= 0:
                break
            month_offset = 5 - month_index
            year = now.year
            month = now.month - month_offset
            while month <= 0:
                month += 12
                year -= 1
            event_date = datetime(year, month, 28, tzinfo=timezone.utc)
            event_id = f"SYNTH-{case['account_id']}-{event_date.strftime('%Y%m')}-{account_index}"
            new_outstanding = max(0, previous_outstanding - amount)
            event = {
                "event_id": event_id,
                "case_id": case.get("account_id"),
                "account_id": case.get("account_id"),
                "event_date": event_date,
                "recovery_amount": amount,
                "previous_outstanding": previous_outstanding,
                "new_outstanding": new_outstanding,
                "recovery_status": case.get("recovery_status"),
                "agent_id": case.get("assigned_agent_id"),
                "data_source": "separate_synthetic_recovery_history",
                "record_type": "SYNTHETIC_DEMO",
            }
            previous_outstanding = new_outstanding
            remaining_recovered -= amount
            events.append(event)
            if recovery_events is not None:
                existing = await recovery_events.find_one({"event_id": event_id})
                if not existing:
                    await recovery_events.insert_one(event)

    groups = {}
    total_loan = sum(int(case.get("loan_amount", 0) or 0) for case in synthetic_cases)
    for event in events:
        event_date = event["event_date"]
        if date_from and event_date < date_from:
            continue
        if date_to and event_date > date_to:
            continue
        key = period_key(event_date)
        item = groups.setdefault(key, {
            "name": key,
            "date": period_label(event_date),
            "recovered_amount": 0,
            "outstanding_amount": 0,
            "recovery_event_count": 0,
            "data_source": "SYNTHETIC_DEMO",
            "synthetic_demo": True,
        })
        item["recovered_amount"] += event["recovery_amount"]
        item["outstanding_amount"] += event["new_outstanding"]
        item["recovery_event_count"] += 1
    for item in groups.values():
        item["recovery_rate"] = round(item["recovered_amount"] / total_loan * 100, 2) if total_loan else None
    return [groups[key] for key in sorted(groups)]


async def outstanding_distribution(db) -> list[dict]:
    cases = await db.recovery_cases.find({}).to_list(length=None)
    buckets = [(0, 50000, "Up to 50K"), (50000, 100000, "50K-100K"), (100000, 250000, "100K-250K"), (250000, 500000, "250K-500K"), (500000, None, "Above 500K")]
    output = []
    for lower, upper, name in buckets:
        matching = [c for c in cases if int(c.get("outstanding_amount", 0) or 0) >= lower and (upper is None or int(c.get("outstanding_amount", 0) or 0) < upper)]
        output.append({"name": name, "count": len(matching), "outstanding_amount": sum(int(c.get("outstanding_amount", 0) or 0) for c in matching)})
    return output


async def promise_performance(db) -> dict:
    promises = await db.promises_to_pay.find({}).to_list(length=None)
    counts = Counter(p.get("status", "Unknown") for p in promises)
    return {"status_distribution": dict(counts), "total_promised_amount": sum(float(p.get("promised_amount", 0) or 0) for p in promises), "record_count": len(promises)}


async def payment_status_analysis(db) -> dict:
    transactions = await db.payment_transactions.find({}).to_list(length=None)
    counts = Counter(t.get("status", "Unknown") for t in transactions)
    return {"status_distribution": dict(counts), "total_amount": sum(float(t.get("amount", 0) or 0) for t in transactions), "verified_count": sum(bool(t.get("verified")) for t in transactions), "record_count": len(transactions)}


async def campaign_performance(db) -> list[dict]:
    campaigns = await db.digital_campaigns.find({}).to_list(length=None)
    output = []
    for campaign in campaigns:
        messages = await db.message_logs.find({"campaign_id": campaign.get("campaign_id")}).to_list(length=None)
        states = Counter(m.get("delivery_state", "unknown") for m in messages)
        output.append({"campaign_id": campaign.get("campaign_id"), "name": campaign.get("name"), "channel": campaign.get("channel"), "message_count": len(messages), "delivery_status": dict(states)})
    return output


async def status_distribution(db) -> list[dict]:
    cases = await db.recovery_cases.find({}).to_list(length=None)
    counts = Counter(c.get("recovery_status", "Unknown") for c in cases)
    return [{"name": name, "count": count} for name, count in counts.items()]

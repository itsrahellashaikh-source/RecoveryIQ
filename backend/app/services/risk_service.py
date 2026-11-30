from datetime import date, datetime, timezone


ENGINE_VERSION = "rule-v1"


def calculate_dpd(last_payment_date: str | date | None, as_of: str | date | None = None) -> int:
    if not last_payment_date:
        return 0
    try:
        last_date = date.fromisoformat(last_payment_date) if isinstance(last_payment_date, str) else last_payment_date
        reference = date.fromisoformat(as_of) if isinstance(as_of, str) else (as_of or datetime.now(timezone.utc).date())
        return max((reference - last_date).days, 0)
    except (TypeError, ValueError):
        return 0


def assess_risk(case: dict, as_of: date | None = None) -> dict:
    dpd = calculate_dpd(case.get("last_payment_date"), as_of)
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

    missed = int(case.get("missed_emi_count", 0) or 0)
    missed_points = min(missed * 3, 20)

    previous = int(case.get("previous_promises", 0) or 0)
    broken = int(case.get("broken_promises", 0) or 0)
    promise_points = round(broken / previous * 20) if previous > 0 else 0

    history_points = {
        "Previously consistent; recent missed EMI": 5,
        "Regular payments; recent delay": 7,
        "Occasional late payments": 10,
        "Multiple missed payments": 13,
        "Irregular repayment pattern": 12,
        "Repeated delinquency": 15,
    }.get(case.get("repayment_history"), 8)

    loan_amount = int(case.get("loan_amount", 0) or 0)
    outstanding = int(case.get("outstanding_amount", 0) or 0)
    ratio = outstanding / loan_amount if loan_amount > 0 else 0
    if ratio > 0.8:
        ratio_points = 5
    elif ratio > 0.5:
        ratio_points = 3
    elif ratio > 0.2:
        ratio_points = 1
    else:
        ratio_points = 0

    score = min(dpd_points + missed_points + promise_points + history_points + ratio_points, 100)
    category = "Low" if score <= 25 else "Medium" if score <= 50 else "High" if score <= 75 else "Critical"

    factor_entries = [
        {"factor": "Days Past Due", "value": f"{dpd} days", "impact": "High" if dpd_points >= 32 else "Medium" if dpd_points >= 25 else "Low", "points": dpd_points},
        {"factor": "Missed EMIs", "value": f"{missed} EMIs missed", "impact": "High" if missed_points >= 15 else "Medium" if missed_points >= 9 else "Low", "points": missed_points},
        {"factor": "Broken Promises", "value": f"{broken} of {previous}", "impact": "High" if promise_points >= 12 else "Medium" if promise_points >= 8 else "Low", "points": promise_points},
        {"factor": "Repayment History", "value": str(case.get("repayment_history", "Unknown")), "impact": "High" if history_points >= 13 else "Medium" if history_points >= 10 else "Low", "points": history_points},
        {"factor": "Outstanding Ratio", "value": f"{ratio:.0%}", "impact": "High" if ratio_points >= 5 else "Medium" if ratio_points >= 3 else "Low", "points": ratio_points},
    ]

    active = [item for item in factor_entries if item["points"] > 0]
    explanation = "; ".join(f"{item['factor']}: {item['value']}" for item in active) or "No major risk factors from available fields"

    return {
        "account_id": case.get("account_id"),
        "score": score,
        "category": category,
        "priority_score": min(score + (25 if dpd > 90 else 10 if dpd > 30 else 0), 100),
        "engine_version": ENGINE_VERSION,
        "factors": factor_entries,
        "explanation": explanation,
        "assessed_at": datetime.now(timezone.utc),
        "calculated_dpd": dpd,
    }


def recommend_strategy(case: dict, assessment: dict) -> dict:
    category = assessment["category"]
    dpd = int(case.get("days_past_due", 0) or 0)
    if category in ("High", "Critical") and dpd > 90:
        strategy = "Field-agent escalation"
        reason = "Critical or high risk with DPD above 90 days requires field escalation and manager review."
    elif category in ("High", "Critical"):
        strategy = "Telecalling follow-up"
        reason = "High-risk case is suitable for direct telecalling while avoiding unsupported field assignment."
    elif category == "Medium":
        strategy = "Telecalling follow-up"
        reason = "Medium risk and available repayment indicators support prioritised telecalling follow-up."
    else:
        strategy = "Digital self-cure"
        reason = "Low-risk case and available data support a lower-touch digital reminder or self-cure workflow."

    return {
        "account_id": case.get("account_id"),
        "recommended_strategy": strategy,
        "reason": reason,
        "risk_score": assessment["score"],
        "risk_category": category,
        "risk_factors": assessment["factors"],
    }

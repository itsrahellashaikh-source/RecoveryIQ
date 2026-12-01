from datetime import datetime, timezone

from app.services.risk_service import assess_risk


async def upsert_agent(db, payload: dict) -> dict:
    now = datetime.now(timezone.utc)
    document = dict(payload)
    document["assigned_cases"] = document.get("assigned_cases", [])
    document["updated_at"] = now
    await db.agents.update_one({"agent_id": document["agent_id"]}, {"$set": document, "$setOnInsert": {"created_at": now}}, upsert=True)
    return await db.agents.find_one({"agent_id": document["agent_id"]})


async def update_agent(db, agent_id: str, updates: dict) -> dict | None:
    clean = {key: value for key, value in updates.items() if value is not None}
    if not clean:
        return await db.agents.find_one({"agent_id": agent_id})
    clean["updated_at"] = datetime.now(timezone.utc)
    await db.agents.update_one({"agent_id": agent_id}, {"$set": clean})
    return await db.agents.find_one({"agent_id": agent_id})


async def agent_workload(db, agent_id: str) -> dict:
    cursor = db.recovery_cases.find({"assigned_agent_id": agent_id})
    cases = await cursor.to_list(length=1000)
    return {
        "agent_id": agent_id,
        "assigned": len(cases),
        "pending": sum(c.get("recovery_status") not in {"Resolved", "Completed"} for c in cases),
        "completed": sum(c.get("recovery_status") in {"Resolved", "Completed"} for c in cases),
        "overdue": sum(int(c.get("days_past_due", 0) or 0) > 0 and c.get("recovery_status") != "Resolved" for c in cases),
    }


async def agent_performance(db, agent_id: str) -> dict:
    workload = await agent_workload(db, agent_id)
    lifecycle = await db.case_lifecycle.find({"new_value": agent_id}).to_list(length=1000)
    return {
        "agent_id": agent_id,
        "workload": workload,
        "recorded_assignment_events": len(lifecycle),
        "status": "recorded-events-only",
    }


async def recommend_agent(db, account: dict) -> dict:
    agents = await db.agents.find({"status": "Active", "availability": {"$ne": "Unavailable"}}).to_list(length=100)
    if not agents:
        return {"agent_id": None, "reason": "No available active agent found"}

    assessment = assess_risk(account) if account.get("account_id") else None
    priority_score = assessment.get("priority_score", 0) if assessment else 0
    ranked = []
    for agent in agents:
        workload = await agent_workload(db, agent["agent_id"])
        territory_match = agent.get("territory", "").lower() in account.get("state", "").lower() or account.get("city", "").lower() in agent.get("territory", "").lower()
        score = int(agent.get("performance_score", 0) or 0) - workload["pending"] * 2 + (20 if territory_match else 0) + round(priority_score * 0.1)
        ranked.append((score, agent, workload))
    ranked.sort(key=lambda item: item[0], reverse=True)
    score, agent, workload = ranked[0]
    return {"agent_id": agent["agent_id"], "workload": workload, "score": score, "reason": "Highest available performance score with territory and workload consideration"}

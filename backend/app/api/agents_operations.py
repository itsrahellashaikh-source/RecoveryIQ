from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from app.database import supabase_client
from app.core.permissions import require_permission
from app.schemas.operations import AgentProfileRequest, AgentProfileUpdate
from app.services.agent_service import agent_performance, agent_workload, recommend_agent, upsert_agent, update_agent
from app.core.security import get_current_user
from app.core.access import authenticated_agent_id, require_role_permission


router = APIRouter(prefix="/operations/agents", tags=["agent-operations"])

_UNSET = object()
database: Any = _UNSET


def require_database():
    db = supabase_client.database if database is _UNSET else database
    if db is None:
        raise HTTPException(status_code=503, detail="Supabase is not configured")
    return db


@router.post("", dependencies=[Depends(require_permission("agents:manage"))])
async def create_agent(payload: AgentProfileRequest):
    db = require_database()
    agent = await upsert_agent(db, payload.model_dump())
    agent.pop("_id", None)
    return agent


@router.get("/{agent_id}")
async def get_agent(agent_id: str, current_user: dict = Depends(get_current_user)):
    if current_user.get("role") == "Field Agent":
        require_role_permission(current_user, "agents:read")
        if agent_id != authenticated_agent_id(current_user):
            raise HTTPException(status_code=404, detail="Agent not found")
    else:
        require_role_permission(current_user, "agents:read")
    db = require_database()
    agent = await db.agents.find_one({"agent_id": agent_id})
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    agent.pop("_id", None)
    return agent


@router.patch("/{agent_id}", dependencies=[Depends(require_permission("agents:manage"))])
async def edit_agent(agent_id: str, payload: AgentProfileUpdate):
    db = require_database()
    agent = await update_agent(db, agent_id, payload.model_dump())
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    agent.pop("_id", None)
    return agent


@router.get("/{agent_id}/workload", dependencies=[Depends(require_permission("agents:read"))])
async def workload(agent_id: str, current_user: dict = Depends(get_current_user)):
    require_role_permission(current_user, "agents:read")
    if current_user.get("role") == "Field Agent" and agent_id != authenticated_agent_id(current_user):
        raise HTTPException(status_code=404, detail="Agent not found")
    db = require_database()
    return await agent_workload(db, agent_id)


@router.get("/{agent_id}/performance", dependencies=[Depends(require_permission("agents:read"))])
async def performance(agent_id: str, current_user: dict = Depends(get_current_user)):
    require_role_permission(current_user, "agents:read")
    if current_user.get("role") == "Field Agent" and agent_id != authenticated_agent_id(current_user):
        raise HTTPException(status_code=404, detail="Agent not found")
    db = require_database()
    return await agent_performance(db, agent_id)


@router.get("/{agent_id}/worklist", dependencies=[Depends(require_permission("agents:read"))])
async def worklist(agent_id: str, status: str | None = None, page: int = Query(default=1, ge=1), page_size: int = Query(default=20, ge=1, le=100), current_user: dict = Depends(get_current_user)):
    db = require_database()
    require_role_permission(current_user, "agents:read")
    if current_user.get("role") == "Field Agent":
        agent_id = authenticated_agent_id(current_user)
    query = {"assigned_agent_id": agent_id}
    if status:
        query["recovery_status"] = status
    total = await db.recovery_cases.count_documents(query)
    cursor = db.recovery_cases.find(query).sort("days_past_due", -1).skip((page - 1) * page_size).limit(page_size)
    items = await cursor.to_list(length=page_size)
    for item in items:
        item.pop("_id", None)
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.post("/{agent_id}/recommend", dependencies=[Depends(require_permission("agents:manage"))])
async def allocation_recommendation(agent_id: str, account_id: str | None = None):
    db = require_database()
    account = {"agent_id": agent_id, "city": "", "state": ""}
    if account_id:
        case = await db.recovery_cases.find_one({"account_id": account_id})
        if not case:
            raise HTTPException(status_code=404, detail="Recovery case not found")
        account.update(case)
    return await recommend_agent(db, account)

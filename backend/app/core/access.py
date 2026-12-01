from fastapi import HTTPException, status

from app.core.permissions import ROLE_PERMISSIONS


def require_role_permission(user: dict, permission: str) -> None:
    role = user.get("role")
    if role not in ROLE_PERMISSIONS or permission not in ROLE_PERMISSIONS[role]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient role permission")


def authenticated_agent_id(user: dict) -> str:
    if user.get("role") != "Field Agent" or not user.get("agent_id"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Authenticated field-agent identity is required")
    return str(user["agent_id"])


async def ensure_case_access(db, user: dict, account_id: str, permission: str = "cases:read") -> dict:
    require_role_permission(user, permission)
    case = await db.recovery_cases.find_one({"account_id": account_id})
    if not case:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recovery case not found")
    if user.get("role") == "Field Agent":
        if case.get("assigned_agent_id") != authenticated_agent_id(user):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recovery case not found")
    return case


async def ensure_borrower_access(db, user: dict, borrower_id: str, permission: str = "borrower_notes:read") -> None:
    require_role_permission(user, permission)
    if user.get("role") == "Field Agent":
        agent_id = authenticated_agent_id(user)
        assigned = await db.recovery_cases.find_one({"borrower_id": borrower_id, "assigned_agent_id": agent_id}, {"_id": 1})
        if not assigned:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Borrower not found")


async def ensure_task_access(db, user: dict, task_id: str, permission: str = "field_tasks:read") -> dict:
    require_role_permission(user, permission)
    task = await db.field_tasks.find_one({"task_id": task_id})
    if not task:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Field task not found")
    if user.get("role") == "Field Agent" and task.get("agent_id") != authenticated_agent_id(user):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Field task not found")
    return task


async def ensure_visit_access(db, user: dict, visit_id: str, permission: str = "field_tasks:read") -> dict:
    require_role_permission(user, permission)
    visit = await db.field_visits.find_one({"visit_id": visit_id})
    if not visit:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Field visit not found")
    if user.get("role") == "Field Agent" and visit.get("agent_id") != authenticated_agent_id(user):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Field visit not found")
    return visit

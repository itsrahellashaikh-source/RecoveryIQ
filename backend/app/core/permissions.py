from fastapi import Depends, HTTPException, status

from app.core.security import get_current_user


ROLE_PERMISSIONS = {
    "Field Agent": {"cases:read", "cases:update_own", "agents:read", "field_tasks:read", "field_visits:write", "borrower_notes:read", "borrower_notes:write", "promises:create", "promises:read"},
    "Level-2 Manager": {"cases:read", "cases:manage", "agents:read", "agents:manage", "field_tasks:manage", "field_visits:write", "borrower_notes:read", "borrowers:manage", "promises:create", "promises:read", "promises:manage", "escalations:manage", "payments:read", "campaigns:read", "analytics:read", "reports:read", "audit:read"},
    "Level-1 Manager": {"cases:read", "cases:manage", "agents:read", "agents:manage", "field_tasks:manage", "field_visits:write", "borrower_notes:read", "borrowers:manage", "promises:create", "promises:read", "promises:manage", "escalations:manage", "payments:read", "campaigns:read", "analytics:read", "reports:read", "reports:export", "audit:read"},
    "Executive": {"cases:read", "cases:manage", "agents:read", "agents:manage", "field_tasks:manage", "field_visits:write", "borrower_notes:read", "borrowers:manage", "payments:read", "payments:manage", "campaigns:read", "campaigns:manage", "promises:create", "promises:read", "promises:manage", "escalations:manage", "analytics:read", "reports:read", "reports:export", "audit:read", "settings:manage", "users:manage"},
}


def require_permission(permission: str):
    async def dependency(current_user: dict = Depends(get_current_user)):
        role = current_user.get("role")
        if role not in ROLE_PERMISSIONS or permission not in ROLE_PERMISSIONS[role]:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient role permission")
        return current_user
    return dependency

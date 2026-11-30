import os
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError

from app.database.connection import database
from app.core.security import create_session, get_current_user, hash_password, verify_password
from app.services.audit_service import append_audit

router = APIRouter(prefix="/api/v1/auth", tags=["authentication"])


class RegisterPayload(BaseModel):
    institution_name: str = Field(min_length=2, max_length=255)
    institution_type: str
    contact_full_name: str = Field(min_length=2, max_length=120)
    business_email: str = Field(min_length=3, max_length=255)
    business_phone: str = Field(default="", max_length=32)
    password: str = Field(min_length=8, max_length=128)
    administrator_email: str | None = None
    designation: str = ""
    administrator_phone: str = ""
    country: str = ""
    state: str = ""
    city: str = ""
    address: str = ""
    registration_number: str = ""
    website: str = ""


class LoginPayload(BaseModel):
    email: str
    password: str
    remember_me: bool = False


class PasswordResetPayload(BaseModel):
    email: str


class ProfileUpdatePayload(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=3, max_length=255)
    phone: str = Field(default="", max_length=32)
    designation: str = Field(default="", max_length=120)
    avatar: str = Field(default="", max_length=256_000)


class PasswordChangePayload(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class UserResponse(BaseModel):
    id: str
    name: str
    email: str
    role: str
    agent_id: str | None = None
    phone: str | None = None
    designation: str | None = None
    institutionName: str | None = None
    accountType: str | None = None
    demoMode: bool = False
    createdAt: str | None = None
    avatar: str | None = None


def require_database():
    if database is None:
        raise HTTPException(status_code=503, detail="MongoDB is not configured")
    return database


@router.post("/register-institution", status_code=status.HTTP_201_CREATED)
async def register_institution(payload: RegisterPayload):
    db = require_database()
    email = (payload.administrator_email or payload.business_email).strip().lower()
    if await db.users.find_one({"email": email}, {"_id": 1}):
        raise HTTPException(status_code=409, detail="An institution account already exists for this administrator email.")

    now = datetime.now(timezone.utc)
    user_id = f"USR-{uuid4()}"
    try:
        await db.users.insert_one({
            "user_id": user_id,
            "name": payload.contact_full_name.strip(),
            "email": email,
            "role": "Field Agent",
            "agent_id": None,
            "phone": payload.administrator_phone.strip() or payload.business_phone.strip(),
            "designation": payload.designation.strip(),
            "is_active": True,
            "institution": {
                "name": payload.institution_name.strip(),
                "institution_type": payload.institution_type,
                "business_phone": payload.business_phone.strip(),
                "business_email": payload.business_email.strip().lower(),
                "country": payload.country.strip(),
                "state": payload.state.strip(),
                "city": payload.city.strip(),
                "address": payload.address.strip(),
                "registration_number": payload.registration_number.strip(),
                "website": payload.website.strip(),
            },
            "account_status": "active",
            "password_hash": hash_password(payload.password),
            "created_at": now,
            "updated_at": now,
        })
    except DuplicateKeyError as exc:
        raise HTTPException(
            status_code=409,
            detail="An institution account already exists for this administrator email.",
        ) from exc
    await append_audit(db, actor={"user_id": user_id, "role": "System"}, action="Institution Registered", entity="users", entity_id=user_id, change_summary={"institution": payload.institution_name, "status": "active"}, correlation_id=None)
    return {"status": "registered", "message": "Institution account created. You can now sign in with the administrator email."}


@router.post("/login")
async def login(payload: LoginPayload, response: Response):
    db = require_database()
    email = payload.email.strip().lower()
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid business email or password.")
    if not user.get("is_active", True) or user.get("account_status") in {"suspended", "disabled"}:
        raise HTTPException(status_code=403, detail="Your account lacks portal access.")
    if user.get("account_status", "active") != "active":
        raise HTTPException(status_code=403, detail="Your account is pending verification.")

    token, ttl_seconds = await create_session(db, user["user_id"], payload.remember_me)
    await append_audit(db, actor=user, action="Login", entity="auth", entity_id=user["user_id"], change_summary={"remember_me": payload.remember_me}, correlation_id=None)
    response.set_cookie(
        key="recoveriq_session", value=token, httponly=True,
        secure=os.getenv("SESSION_COOKIE_SECURE", "false").lower() in {"1", "true", "yes"},
        samesite=os.getenv("SESSION_COOKIE_SAMESITE", "lax"),
        max_age=ttl_seconds,
        path="/",
    )
    institution = user.get("institution") or {}
    return {
        "user": {
            "id": user["user_id"], "name": user["name"], "email": user["email"],
            "role": user["role"], "agent_id": user.get("agent_id"),
            "phone": user.get("phone"), "designation": user.get("designation"),
            "institutionName": institution.get("name"), "accountType": "Institution User",
            "demoMode": False,
            "createdAt": user.get("created_at").isoformat() if user.get("created_at") else None,
            "avatar": user.get("avatar"),
        },
        "expires_in_seconds": ttl_seconds,
    }


@router.get("/me", response_model=UserResponse)
async def me(current_user: dict = Depends(get_current_user)):
    institution = current_user.get("institution") or {}
    return UserResponse(
        id=current_user["user_id"], name=current_user["name"], email=current_user["email"],
        role=current_user["role"], agent_id=current_user.get("agent_id"),
        phone=current_user.get("phone"), designation=current_user.get("designation"),
        institutionName=institution.get("name"), accountType="Institution User",
        createdAt=current_user.get("created_at").isoformat() if current_user.get("created_at") else None,
        avatar=current_user.get("avatar"),
    )


@router.patch("/me", response_model=UserResponse)
async def update_me(payload: ProfileUpdatePayload, current_user: dict = Depends(get_current_user)):
    db = require_database()
    email = payload.email.strip().lower()
    existing = await db.users.find_one({"email": email, "user_id": {"$ne": current_user["user_id"]}}, {"_id": 1})
    if existing:
        raise HTTPException(status_code=409, detail="Another account already uses this email address.")
    await db.users.update_one({"user_id": current_user["user_id"]}, {"$set": {
        "name": payload.name.strip(),
        "email": email,
        "phone": payload.phone.strip(),
        "designation": payload.designation.strip(),
        "avatar": payload.avatar,
        "updated_at": datetime.now(timezone.utc),
    }})
    updated = await db.users.find_one({"user_id": current_user["user_id"]})
    institution = updated.get("institution") or {}
    return UserResponse(
        id=updated["user_id"], name=updated["name"], email=updated["email"],
        role=updated["role"], agent_id=updated.get("agent_id"),
        phone=updated.get("phone"), designation=updated.get("designation"),
        institutionName=institution.get("name"), accountType="Institution User",
        createdAt=updated.get("created_at").isoformat() if updated.get("created_at") else None,
        avatar=updated.get("avatar"),
    )


@router.post("/change-password")
async def change_password(payload: PasswordChangePayload, current_user: dict = Depends(get_current_user)):
    if not verify_password(payload.current_password, current_user.get("password_hash", "")):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")
    db = require_database()
    await db.users.update_one({"user_id": current_user["user_id"]}, {"$set": {
        "password_hash": hash_password(payload.new_password),
        "updated_at": datetime.now(timezone.utc),
    }})
    return {"status": "updated", "message": "Password changed successfully."}


@router.post("/logout")
async def logout(request: Request, response: Response):
    db = require_database()
    token = request.cookies.get("recoveriq_session")
    authorization = request.headers.get("Authorization", "")
    if authorization.startswith("Bearer "):
        token = authorization.removeprefix("Bearer ").strip()
    if token:
        session = await db.sessions.find_one({"token": token})
        if session:
            user = await db.users.find_one({"user_id": session.get("user_id")})
            await append_audit(db, actor=user or {"user_id": session.get("user_id"), "role": "Unknown"}, action="Logout", entity="auth", entity_id=session.get("user_id"), change_summary={"session": "deleted"}, correlation_id=None)
        await db.sessions.delete_one({"token": token})
    response.delete_cookie(
        "recoveriq_session",
        secure=os.getenv("SESSION_COOKIE_SECURE", "false").lower() in {"1", "true", "yes"},
        samesite=os.getenv("SESSION_COOKIE_SAMESITE", "lax"),
        path="/",
    )
    return {"status": "logged_out"}


@router.post("/forgot-password")
async def forgot_password(payload: PasswordResetPayload):
    raise HTTPException(
        status_code=503,
        detail="Password reset email delivery is not configured. No email was sent.",
    )

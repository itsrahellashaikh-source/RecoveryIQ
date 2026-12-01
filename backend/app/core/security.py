from datetime import datetime, timedelta, timezone
import hashlib
import secrets
from typing import Any

from fastapi import HTTPException, Request, status

from app.database import supabase_client


_UNSET = object()
database: Any = _UNSET


def _active_database():
    return supabase_client.database if database is _UNSET else database


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 120_000).hex()
    return f"pbkdf2_sha256${salt}${digest}"


def verify_password(password: str, password_hash: str) -> bool:
    try:
        algorithm, salt, expected = password_hash.split("$", 2)
        if algorithm != "pbkdf2_sha256":
            return False
        actual = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 120_000).hex()
        return secrets.compare_digest(actual, expected)
    except ValueError:
        return False


def _parse_utc_datetime(value: datetime | str) -> datetime:
    if isinstance(value, str):
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    else:
        parsed = value
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


async def create_session(db, user_id: str, remember_me: bool) -> tuple[str, int]:
    token = secrets.token_urlsafe(48)
    ttl_seconds = 30 * 24 * 60 * 60 if remember_me else 60 * 60
    expires_at = datetime.now(timezone.utc) + timedelta(seconds=ttl_seconds)
    await db.sessions.insert_one({
        "token": token,
        "user_id": user_id,
        "expires_at": expires_at,
        "created_at": datetime.now(timezone.utc),
    })
    return token, ttl_seconds


async def get_current_user(request: Request):
    db = _active_database()
    if db is None:
        raise HTTPException(status_code=503, detail="Supabase is not configured")

    authorization = request.headers.get("Authorization", "")
    token = authorization.removeprefix("Bearer ").strip() if authorization.startswith("Bearer ") else ""
    if not token:
        token = request.cookies.get("recoveriq_session") or ""
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")

    session = await db.sessions.find_one({"token": token})
    if not session:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid session")

    expires_at = _parse_utc_datetime(session["expires_at"])
    if expires_at <= datetime.now(timezone.utc):
        await db.sessions.delete_one({"token": token})
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired")

    user = await db.users.find_one({"user_id": session["user_id"]})
    if not user or not user.get("is_active", True):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Inactive or missing user")
    if user.get("account_status", "active") != "active":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account is not active")
    if user.get("role") not in {"Field Agent", "Level-2 Manager", "Level-1 Manager", "Executive"}:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User role is not permitted")
    return user

import asyncio
from datetime import date, datetime, timezone
import os
from pathlib import Path
import re
from types import SimpleNamespace
from typing import Any

from dotenv import load_dotenv
from postgrest.exceptions import APIError
from supabase import Client, create_client


_BACKEND_ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(_BACKEND_ENV_PATH)


class DuplicateRecordError(Exception):
    """Raised when an insert or update violates a PostgreSQL unique constraint."""


def _is_placeholder(value: str | None) -> bool:
    if not value or not value.strip():
        return True
    cleaned = value.strip().lower()
    return (
        "<your-supabase-project>" in cleaned
        or "your-supabase-key" in cleaned
        or cleaned in {"changeme", "placeholder"}
    )


def _serialize_value(value: Any) -> Any:
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, dict):
        return {k: _serialize_value(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_serialize_value(item) for item in value]
    return value


def _serialize_doc(document: dict[str, Any]) -> dict[str, Any]:
    return {
        k: _serialize_value(v)
        for k, v in document.items()
        if k != "_id"
    }


def _unescape_regex_for_ilike(pattern: str) -> str:
    # `re.escape` escapes dots/hyphens/etc. with backslashes; strip backslashes for SQL ILIKE.
    unescaped = re.sub(r"\\(.)", r"\1", str(pattern))
    return unescaped.replace("%", "\\%").replace("_", "\\_")


def _postgrest_col(field: str) -> str:
    if "." not in field:
        return field
    head, *rest = field.split(".")
    if len(rest) == 1:
        return f"{head}->>{rest[0]}"
    path = "->".join(rest[:-1])
    return f"{head}->{path}->>{rest[-1]}"


def _extract_nested(doc: dict[str, Any], field: str) -> Any:
    current: Any = doc
    for part in field.split("."):
        if not isinstance(current, dict):
            return None
        current = current.get(part)
    return current


def _project_doc(doc: dict[str, Any], projection: dict[str, int] | None) -> dict[str, Any]:
    if not projection:
        return dict(doc)
    included = {k for k, v in projection.items() if v and k != "_id"}
    if included:
        return {k: doc[k] for k in included if k in doc}
    excluded = {k for k, v in projection.items() if not v}
    return {k: v for k, v in doc.items() if k not in excluded}


def _is_duplicate_api_error(exc: APIError) -> bool:
    code = getattr(exc, "code", None)
    message = str(exc).lower()
    return code == "23505" or "23505" in message or "duplicate key" in message


def _apply_filters(builder: Any, query: dict[str, Any] | None) -> tuple[Any, bool]:
    """Apply Mongo-style filter dict to a PostgREST query builder.

    Returns `(builder, empty_short_circuit)` where `empty_short_circuit` is True
    if an `$in: []` condition makes matching impossible.
    """
    if not query:
        return builder, False

    for field, condition in query.items():
        if field == "$or" and isinstance(condition, list):
            or_clauses: list[str] = []
            for clause in condition:
                if not isinstance(clause, dict):
                    continue
                for sub_field, sub_val in clause.items():
                    col = _postgrest_col(sub_field)
                    if isinstance(sub_val, dict) and "$regex" in sub_val:
                        escaped = _unescape_regex_for_ilike(sub_val["$regex"])
                        escaped = escaped.replace(",", "\\,")
                        or_clauses.append(f"{col}.ilike.*{escaped}*")
                    else:
                        or_clauses.append(f"{col}.eq.{_serialize_value(sub_val)}")
            if or_clauses:
                builder = builder.or_(",".join(or_clauses))
            continue

        col = _postgrest_col(field)
        if isinstance(condition, dict):
            if "$ne" in condition:
                val = _serialize_value(condition["$ne"])
                if val is None:
                    builder = builder.not_.is_(col, "null")
                else:
                    builder = builder.neq(col, val)
            if "$in" in condition:
                values = [_serialize_value(v) for v in condition["$in"]]
                if not values:
                    return builder, True
                builder = builder.in_(col, values)
            if "$gte" in condition:
                builder = builder.gte(col, _serialize_value(condition["$gte"]))
            if "$lte" in condition:
                builder = builder.lte(col, _serialize_value(condition["$lte"]))
            if "$gt" in condition:
                builder = builder.gt(col, _serialize_value(condition["$gt"]))
            if "$lt" in condition:
                builder = builder.lt(col, _serialize_value(condition["$lt"]))
            if "$exists" in condition:
                if condition["$exists"]:
                    builder = builder.not_.is_(col, "null")
                else:
                    builder = builder.is_(col, "null")
            if "$regex" in condition:
                pattern = _unescape_regex_for_ilike(condition["$regex"])
                options = str(condition.get("$options", ""))
                if "i" in options.lower():
                    builder = builder.ilike(col, f"%{pattern}%")
                else:
                    builder = builder.like(col, f"%{pattern}%")
        else:
            val = _serialize_value(condition)
            if val is None:
                builder = builder.is_(col, "null")
            else:
                builder = builder.eq(col, val)
    return builder, False


class SupabaseCursor:
    def __init__(self, table: "SupabaseTable", query: dict[str, Any] | None, projection: dict[str, int] | None = None):
        self._table = table
        self._query = dict(query or {})
        self._projection = projection
        self._sort_spec: tuple[str, int] | None = None
        self._skip = 0
        self._limit: int | None = None

    def sort(self, field: str, direction: int = 1) -> "SupabaseCursor":
        self._sort_spec = (field, direction)
        return self

    def skip(self, value: int) -> "SupabaseCursor":
        self._skip = max(0, int(value))
        return self

    def limit(self, value: int) -> "SupabaseCursor":
        self._limit = max(0, int(value))
        return self

    async def to_list(self, length: int | None = None) -> list[dict[str, Any]]:
        effective_limit = self._limit if self._limit is not None else length

        def _exec() -> list[dict[str, Any]]:
            select_cols = "*"
            if self._projection:
                included = [k for k, v in self._projection.items() if v and k != "_id"]
                if included:
                    select_cols = ",".join(included)

            builder = self._table._client.table(self._table._name).select(select_cols)
            builder, empty = _apply_filters(builder, self._query)
            if empty:
                return []

            nested_sort = self._sort_spec is not None and "." in self._sort_spec[0]
            if self._sort_spec and not nested_sort:
                field, direction = self._sort_spec
                builder = builder.order(field, desc=(direction < 0))

            if not nested_sort and (self._skip > 0 or effective_limit is not None):
                start = self._skip
                end = start + effective_limit - 1 if effective_limit is not None else start + 999
                if effective_limit == 0:
                    return []
                builder = builder.range(start, end)

            response = builder.execute()
            rows = list(response.data or [])

            if nested_sort and self._sort_spec:
                field, direction = self._sort_spec
                rows.sort(
                    key=lambda row: (
                        _extract_nested(row, field) is None,
                        _extract_nested(row, field) if isinstance(_extract_nested(row, field), (int, float)) else str(_extract_nested(row, field) or ""),
                    ),
                    reverse=(direction < 0),
                )
                if self._skip:
                    rows = rows[self._skip :]
                if effective_limit is not None:
                    rows = rows[:effective_limit]

            return [_project_doc(row, self._projection) for row in rows]

        return await asyncio.to_thread(_exec)


class SupabaseTable:
    def __init__(self, client: Client, name: str):
        self._client = client
        self._name = name

    def find(self, query: dict[str, Any] | None = None, projection: dict[str, int] | None = None) -> SupabaseCursor:
        return SupabaseCursor(self, query, projection)

    async def find_one(self, query: dict[str, Any] | None = None, projection: dict[str, int] | None = None) -> dict[str, Any] | None:
        rows = await self.find(query, projection).limit(1).to_list(length=1)
        return rows[0] if rows else None

    async def count_documents(self, query: dict[str, Any] | None = None) -> int:
        def _exec() -> int:
            builder = self._client.table(self._name).select("*", count="exact", head=True)
            builder, empty = _apply_filters(builder, query)
            if empty:
                return 0
            response = builder.execute()
            return int(response.count or 0)

        return await asyncio.to_thread(_exec)

    async def insert_one(self, document: dict[str, Any]) -> SimpleNamespace:
        payload = _serialize_doc(document)

        def _exec() -> None:
            try:
                self._client.table(self._name).insert(payload).execute()
            except APIError as exc:
                if _is_duplicate_api_error(exc):
                    raise DuplicateRecordError(str(exc)) from exc
                raise

        await asyncio.to_thread(_exec)
        return SimpleNamespace(acknowledged=True)

    async def update_one(self, query: dict[str, Any], update: dict[str, Any], upsert: bool = False) -> SimpleNamespace:
        set_fields = _serialize_doc(dict(update.get("$set", {})))
        set_on_insert = _serialize_doc(dict(update.get("$setOnInsert", {})))

        def _exec() -> int:
            builder = self._client.table(self._name).select("*")
            builder, empty = _apply_filters(builder, query)
            if empty:
                return 0
            existing = list(builder.limit(1).execute().data or [])

            if existing:
                if set_fields:
                    upd_builder = self._client.table(self._name).update(set_fields)
                    upd_builder, _ = _apply_filters(upd_builder, query)
                    upd_builder.execute()
                return len(existing)

            if upsert:
                new_doc: dict[str, Any] = {}
                for key, value in query.items():
                    if not isinstance(value, dict) and "." not in key:
                        new_doc[key] = _serialize_value(value)
                new_doc.update(set_on_insert)
                new_doc.update(set_fields)
                try:
                    self._client.table(self._name).insert(new_doc).execute()
                    return 1
                except APIError as exc:
                    if _is_duplicate_api_error(exc):
                        if set_fields:
                            upd_builder = self._client.table(self._name).update(set_fields)
                            upd_builder, _ = _apply_filters(upd_builder, query)
                            upd_builder.execute()
                        return 1
                    raise
            return 0

        matched = await asyncio.to_thread(_exec)
        return SimpleNamespace(matched_count=matched)

    async def delete_one(self, query: dict[str, Any]) -> SimpleNamespace:
        def _exec() -> int:
            builder = self._client.table(self._name).delete()
            builder, empty = _apply_filters(builder, query)
            if empty:
                return 0
            response = builder.execute()
            return len(response.data or [])

        deleted = await asyncio.to_thread(_exec)
        return SimpleNamespace(deleted_count=deleted)


class SupabaseDatabase:
    """Async repository wrapper exposing Supabase tables via attribute access."""

    def __init__(self, client: Client):
        self._client = client

    def __getattr__(self, name: str) -> SupabaseTable:
        if name.startswith("_"):
            raise AttributeError(name)
        return SupabaseTable(self._client, name)


SUPABASE_URL: str | None = None
SUPABASE_KEY: str | None = None
supabase_client_instance: Client | None = None
database: SupabaseDatabase | None = None


def configure_supabase(url: str | None = None, key: str | None = None) -> SupabaseDatabase | None:
    global SUPABASE_URL, SUPABASE_KEY, supabase_client_instance, database
    resolved_url = url if url is not None else os.getenv("SUPABASE_URL")
    resolved_key = key if key is not None else (os.getenv("SUPABASE_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY"))

    if _is_placeholder(resolved_url) or _is_placeholder(resolved_key):
        SUPABASE_URL = None
        SUPABASE_KEY = None
        supabase_client_instance = None
        database = None
        return None

    SUPABASE_URL = resolved_url.strip()
    SUPABASE_KEY = resolved_key.strip()
    supabase_client_instance = create_client(SUPABASE_URL, SUPABASE_KEY)
    database = SupabaseDatabase(supabase_client_instance)
    return database


def get_database() -> SupabaseDatabase | None:
    return database


async def database_status(client: Client | None = None, db: SupabaseDatabase | None = None) -> str:
    active_client = client if client is not None else supabase_client_instance
    active_db = db if db is not None else database
    if active_client is None or active_db is None:
        return "not_configured"
    try:
        await asyncio.to_thread(lambda: active_client.table("system_settings").select("key").limit(1).execute())
        return "connected"
    except Exception:
        return "unavailable"


async def close_supabase(client: Client | None = None) -> None:
    active_client = client if client is not None else supabase_client_instance
    close_fn = getattr(active_client, "close", None)
    if callable(close_fn):
        result = close_fn()
        if asyncio.iscoroutine(result):
            await result


configure_supabase()

import asyncio
from datetime import datetime, timezone

from postgrest.exceptions import APIError

from app.database.supabase_client import DuplicateRecordError, SupabaseDatabase


class FakeResponse:
    def __init__(self, data=None, count=None):
        self.data = data if data is not None else []
        self.count = count


class FakePostgrestTable:
    def __init__(self, rows: list[dict], unique_fields: tuple[str, ...] = ()):
        self.rows = rows
        self.unique_fields = unique_fields
        self._op = "select"
        self._filters = []
        self._order = None
        self._range = None
        self._limit = None
        self._count = None
        self._head = False
        self._payload = None

    def select(self, cols="*", count=None, head=False):
        self._op = "select"
        self._count = count
        self._head = head
        return self

    def insert(self, payload):
        self._op = "insert"
        self._payload = payload
        return self

    def update(self, payload):
        self._op = "update"
        self._payload = payload
        return self

    def delete(self):
        self._op = "delete"
        return self

    def eq(self, col, val):
        self._filters.append(("eq", col, val))
        return self

    def neq(self, col, val):
        self._filters.append(("neq", col, val))
        return self

    def in_(self, col, vals):
        self._filters.append(("in", col, vals))
        return self

    def gte(self, col, val):
        self._filters.append(("gte", col, val))
        return self

    def lte(self, col, val):
        self._filters.append(("lte", col, val))
        return self

    def ilike(self, col, pattern):
        self._filters.append(("ilike", col, pattern))
        return self

    @property
    def not_(self):
        outer = self

        class _Not:
            def is_(self, col, val):
                outer._filters.append(("not_is", col, val))
                return outer

        return _Not()

    def is_(self, col, val):
        self._filters.append(("is", col, val))
        return self

    def order(self, col, desc=False):
        self._order = (col, desc)
        return self

    def limit(self, n):
        self._limit = n
        return self

    def range(self, start, end):
        self._range = (start, end)
        return self

    @staticmethod
    def _col_value(row, col):
        if "->>" in col:
            parent, child = col.split("->>", 1)
            val = row.get(parent)
            return val.get(child) if isinstance(val, dict) else None
        return row.get(col)

    def _matches(self, row):
        for op, col, val in self._filters:
            actual = self._col_value(row, col)
            if op == "eq" and actual != val:
                return False
            if op == "neq" and actual == val:
                return False
            if op == "in" and actual not in val:
                return False
            if op == "gte" and (actual is None or actual < val):
                return False
            if op == "lte" and (actual is None or actual > val):
                return False
            if op == "is" and val == "null" and actual is not None:
                return False
            if op == "not_is" and val == "null" and actual is None:
                return False
            if op == "ilike":
                needle = val.strip("%").lower()
                if needle not in str(actual or "").lower():
                    return False
        return True

    def execute(self):
        if self._op == "insert":
            for field in self.unique_fields:
                if any(r.get(field) == self._payload.get(field) for r in self.rows):
                    raise APIError({"code": "23505", "message": f"duplicate key value violates unique constraint ({field})"})
            self.rows.append(dict(self._payload))
            return FakeResponse([dict(self._payload)])

        if self._op == "update":
            updated = []
            for row in self.rows:
                if self._matches(row):
                    row.update(self._payload)
                    updated.append(dict(row))
            return FakeResponse(updated)

        if self._op == "delete":
            kept = []
            deleted = []
            for row in self.rows:
                if self._matches(row):
                    deleted.append(dict(row))
                else:
                    kept.append(row)
            self.rows[:] = kept
            return FakeResponse(deleted)

        matched = [dict(r) for r in self.rows if self._matches(r)]
        if self._order:
            col, desc = self._order
            matched.sort(key=lambda r: r.get(col) or "", reverse=desc)
        total = len(matched)
        if self._range:
            start, end = self._range
            matched = matched[start : end + 1]
        elif self._limit is not None:
            matched = matched[: self._limit]
        return FakeResponse([] if self._head else matched, count=total if self._count == "exact" else None)


class FakeSupabaseClient:
    def __init__(self):
        self.store = {
            "users": [],
            "recovery_cases": [],
            "system_settings": [],
        }
        self.unique = {
            "users": ("email", "user_id"),
            "recovery_cases": ("account_id",),
            "system_settings": ("key",),
        }

    def table(self, name):
        return FakePostgrestTable(self.store.setdefault(name, []), self.unique.get(name, ()))


def test_supabase_adapter_crud_upsert_and_duplicate_mapping():
    db = SupabaseDatabase(FakeSupabaseClient())
    now = datetime.now(timezone.utc)

    async def run():
        await db.users.insert_one({"user_id": "U-1", "email": "a@b.com", "institution": {"name": "Test Bank"}, "created_at": now})
        found = await db.users.find_one({"email": "a@b.com", "institution.name": {"$exists": True}})
        assert found["user_id"] == "U-1"
        assert isinstance(found["created_at"], str)

        try:
            await db.users.insert_one({"user_id": "U-2", "email": "a@b.com"})
            assert False, "Expected DuplicateRecordError"
        except DuplicateRecordError:
            pass

        res = await db.system_settings.update_one(
            {"key": "quiet_hours"},
            {"$set": {"value": True}, "$setOnInsert": {"created_at": now}},
            upsert=True,
        )
        assert res.matched_count == 1
        assert await db.system_settings.count_documents({}) == 1

        empty_in = await db.recovery_cases.find({"account_id": {"$in": []}}).to_list(length=None)
        assert empty_in == []

        await db.users.delete_one({"user_id": "U-1"})
        assert await db.users.find_one({"user_id": "U-1"}) is None

    asyncio.run(run())

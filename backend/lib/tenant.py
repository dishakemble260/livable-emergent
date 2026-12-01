"""Tenant isolation: every shop-data collection is automatically limited to the selected company.

`db.<collection>` for a TENANT collection returns a ScopedCollection that adds
`company_id` to every filter, insert, upsert and aggregation. The company comes from a
context variable set by the request's company dependency (lib/auth.current_member) or by
`company_scope()` in background jobs. With no company set, any access raises — fail closed,
never "all companies".
"""

import json
import uuid
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timezone
from typing import Any, Optional

TENANT_COLLECTIONS = {
    "products", "sales", "services", "production", "expenses", "orders",
    "purchase_orders", "settings", "insights", "quotations", "customers", "assets", "purchase_bills",
}

_company: ContextVar[Optional[str]] = ContextVar("company_id", default=None)
_actor: ContextVar[Optional[dict]] = ContextVar("actor", default=None)

# Record history ("who changed what"): every write to a company collection is logged to
# db.record_history with the signed-in person. Logging never blocks or fails the write itself.
HISTORY_SKIP = {"insights"}
_SKIP_FIELDS = {"_id", "company_id", "updated_at"}
_LABEL_KEYS = ("bill_no", "po_no", "code", "category", "customer_name", "product_name", "name", "description")


def set_actor(actor: Optional[dict]) -> None:
    _actor.set(actor)


def _fmt(v: Any) -> str:
    if v is None:
        return ""
    if isinstance(v, list):
        return f"[{len(v)} entries]"
    if isinstance(v, str):
        return v[:120]
    return json.dumps(v, default=str)[:120]


def _label(doc: Optional[dict]) -> str:
    if not doc:
        return ""
    if doc.get("code") and doc.get("name"):
        return f"{doc['code']} · {doc['name']}"[:120]
    for k in _LABEL_KEYS:
        if doc.get(k):
            return str(doc[k])[:120]
    return str(doc.get("id", ""))[:120]


def _diff(before: dict, after: dict) -> list[dict]:
    out = []
    for k in sorted((set(before) | set(after)) - _SKIP_FIELDS):
        if before.get(k) != after.get(k):
            out.append({"field": k, "old": _fmt(before.get(k)), "new": _fmt(after.get(k))})
    return out[:40]


def set_company(company_id: str) -> None:
    _company.set(company_id)


def current_company_id() -> str:
    cid = _company.get()
    if not cid:
        raise RuntimeError("Shop data accessed without a selected company")
    return cid


@contextmanager
def company_scope(company_id: str):
    token = _company.set(company_id)
    try:
        yield
    finally:
        _company.reset(token)


class ScopedCollection:
    def __init__(self, coll):
        self._c = coll
        self._name = coll.name

    async def _log(self, action: str, doc: Optional[dict], changes: Optional[list] = None, count: int = 1) -> None:
        if self._name in HISTORY_SKIP:
            return
        try:
            a = _actor.get() or {}
            await self._c.database["record_history"].insert_one({
                "id": str(uuid.uuid4()), "company_id": current_company_id(), "at": datetime.now(timezone.utc).isoformat(),
                "actor_user_id": a.get("user_id", "system"), "actor_email": a.get("email", ""),
                "actor_name": a.get("name", "") or ("System" if not a else ""),
                "collection": self._name, "action": action, "record_id": str((doc or {}).get("id", "")),
                "label": _label(doc), "changes": changes or [], "count": count,
            })
        except Exception:  # noqa: BLE001 — history must never break the real write
            pass

    async def _logged_update(self, op: str, filter: dict, *args: Any, **kw: Any):
        f = self._f(filter)
        before = await self._c.find_one(f)
        res = await getattr(self._c, op)(f, *args, **kw)
        if before:
            after = await self._c.find_one({"_id": before["_id"]}) or {}
            ch = _diff(before, after)
            if ch:
                await self._log("update", after or before, ch)
        else:
            up = getattr(res, "upserted_id", None)
            if up is not None:
                after = await self._c.find_one({"_id": up})
                await self._log("create", after)
        return res

    def _f(self, flt: Optional[dict]) -> dict:
        return {**(flt or {}), "company_id": current_company_id()}

    def _doc(self, doc: dict) -> dict:
        doc["company_id"] = current_company_id()
        return doc

    def find(self, filter: Optional[dict] = None, *args: Any, **kw: Any):
        return self._c.find(self._f(filter), *args, **kw)

    async def find_one(self, filter: Optional[dict] = None, *args: Any, **kw: Any):
        return await self._c.find_one(self._f(filter), *args, **kw)

    async def count_documents(self, filter: Optional[dict] = None, *args: Any, **kw: Any):
        return await self._c.count_documents(self._f(filter), *args, **kw)

    async def distinct(self, key: str, filter: Optional[dict] = None, *args: Any, **kw: Any):
        return await self._c.distinct(key, self._f(filter), *args, **kw)

    async def insert_one(self, doc: dict, *args: Any, **kw: Any):
        res = await self._c.insert_one(self._doc(doc), *args, **kw)
        await self._log("create", doc)
        return res

    async def insert_many(self, docs: list, *args: Any, **kw: Any):
        res = await self._c.insert_many([self._doc(d) for d in docs], *args, **kw)
        for d in docs:
            await self._log("create", d)
        return res

    async def update_one(self, filter: dict, update: Any, *args: Any, **kw: Any):
        return await self._logged_update("update_one", filter, update, *args, **kw)

    async def update_many(self, filter: dict, update: Any, *args: Any, **kw: Any):
        res = await self._c.update_many(self._f(filter), update, *args, **kw)
        if res.modified_count:
            await self._log("update_many", None, [{"field": k, "old": "", "new": _fmt(v)} for k, v in (update.get("$set") or {}).items()][:40]
                            if isinstance(update, dict) else [], res.modified_count)
        return res

    async def replace_one(self, filter: dict, doc: dict, *args: Any, **kw: Any):
        return await self._logged_update("replace_one", filter, self._doc(doc), *args, **kw)

    async def find_one_and_update(self, filter: dict, update: Any, *args: Any, **kw: Any):
        f = self._f(filter)
        before = await self._c.find_one(f)
        res = await self._c.find_one_and_update(f, update, *args, **kw)
        if before:
            after = await self._c.find_one({"_id": before["_id"]}) or {}
            ch = _diff(before, after)
            if ch:
                await self._log("update", after, ch)
        return res

    async def delete_one(self, filter: dict, *args: Any, **kw: Any):
        f = self._f(filter)
        before = await self._c.find_one(f)
        res = await self._c.delete_one(f, *args, **kw)
        if res.deleted_count and before:
            await self._log("delete", before)
        return res

    async def delete_many(self, filter: dict, *args: Any, **kw: Any):
        res = await self._c.delete_many(self._f(filter), *args, **kw)
        if res.deleted_count:
            await self._log("delete_many", None, [], res.deleted_count)
        return res

    def aggregate(self, pipeline: list, *args: Any, **kw: Any):
        return self._c.aggregate([{"$match": {"company_id": current_company_id()}}, *pipeline], *args, **kw)

    def __getattr__(self, name: str):
        raise AttributeError(f"'{name}' is not allowed on a company-scoped collection")


class TenantDB:
    """Drop-in for the motor database: tenant collections are scoped, platform ones pass through."""

    def __init__(self, raw):
        self._raw = raw

    def __getattr__(self, name: str):
        coll = getattr(self._raw, name)
        return ScopedCollection(coll) if name in TENANT_COLLECTIONS else coll

    def __getitem__(self, name: str):
        return self.__getattr__(name)

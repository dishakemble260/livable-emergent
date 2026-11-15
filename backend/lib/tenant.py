"""Tenant isolation: every shop-data collection is automatically limited to the selected company.

`db.<collection>` for a TENANT collection returns a ScopedCollection that adds
`company_id` to every filter, insert, upsert and aggregation. The company comes from a
context variable set by the request's company dependency (lib/auth.current_member) or by
`company_scope()` in background jobs. With no company set, any access raises — fail closed,
never "all companies".
"""

from contextlib import contextmanager
from contextvars import ContextVar
from typing import Any, Optional

TENANT_COLLECTIONS = {
    "products", "sales", "services", "production", "expenses", "orders",
    "purchase_orders", "settings", "insights",
}

_company: ContextVar[Optional[str]] = ContextVar("company_id", default=None)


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
        return await self._c.insert_one(self._doc(doc), *args, **kw)

    async def insert_many(self, docs: list, *args: Any, **kw: Any):
        return await self._c.insert_many([self._doc(d) for d in docs], *args, **kw)

    async def update_one(self, filter: dict, update: Any, *args: Any, **kw: Any):
        return await self._c.update_one(self._f(filter), update, *args, **kw)

    async def update_many(self, filter: dict, update: Any, *args: Any, **kw: Any):
        return await self._c.update_many(self._f(filter), update, *args, **kw)

    async def replace_one(self, filter: dict, doc: dict, *args: Any, **kw: Any):
        return await self._c.replace_one(self._f(filter), self._doc(doc), *args, **kw)

    async def find_one_and_update(self, filter: dict, update: Any, *args: Any, **kw: Any):
        return await self._c.find_one_and_update(self._f(filter), update, *args, **kw)

    async def delete_one(self, filter: dict, *args: Any, **kw: Any):
        return await self._c.delete_one(self._f(filter), *args, **kw)

    async def delete_many(self, filter: dict, *args: Any, **kw: Any):
        return await self._c.delete_many(self._f(filter), *args, **kw)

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

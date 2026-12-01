"""Reset one *test* login completely so its email can sign up again from scratch.

Removes, for exactly one email: the Clerk login(s), the app user record (soft: email cleared), the subscriber
account(s) it owns, those accounts' companies with all of their shop data, its memberships and its free-trial
registration. Refuses the platform owner (ADMIN_EMAIL), the migrated main company and anything with a paid
subscription. Used by the Super Admin "Logins" tab and by the one-time startup reset below.
"""

import logging
import os

import requests
from starlette.concurrency import run_in_threadpool

from lib.auth import _admin_emails, audit, now_iso
from lib.db import raw_db
from lib.tenant import TENANT_COLLECTIONS

logger = logging.getLogger(__name__)
CLERK = "https://api.clerk.com/v1"

# One-time resets requested by the platform owner; each runs once per environment (db.maintenance_runs).
ONE_TIME_RESETS = ["livabledesignstudio@gmail.com"]


def _clerk(method: str, path: str, **kw) -> requests.Response:
    return requests.request(method, CLERK + path, timeout=15, **kw,
                            headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "emergent-app"})


def clerk_users_for(email: str) -> list[dict]:
    r = _clerk("GET", "/users", params={"email_address": email, "limit": 20})
    r.raise_for_status()
    return r.json()


def _methods(u: dict) -> list[str]:
    m = ["google"] if any("google" in (x.get("provider") or "") for x in u.get("external_accounts") or []) else []
    return m + (["password"] if u.get("password_enabled") else [])


def google_only_logins() -> list[dict]:
    """Every Clerk login that can only sign in with Google (now switched off) — they need a reset or re-sign-up."""
    out, offset = [], 0
    while True:
        r = _clerk("GET", "/users", params={"limit": 200, "offset": offset})
        r.raise_for_status()
        batch = r.json()
        for u in batch:
            m = _methods(u)
            if "google" in m and "password" not in m:
                emails = [e["email_address"].lower() for e in u.get("email_addresses") or []]
                out.append({"clerk_user_id": u["id"], "email": emails[0] if emails else "", "methods": m})
        if len(batch) < 200:
            return out
        offset += 200


async def plan_reset(email: str) -> dict:
    """What a reset would remove (read-only)."""
    email = email.strip().lower()
    clerk = await run_in_threadpool(clerk_users_for, email)
    uids = {u["id"] for u in clerk}
    uids |= {u["user_id"] async for u in raw_db.users.find({"email": email}, {"_id": 0, "user_id": 1})}
    accounts = [a async for a in raw_db.accounts.find(
        {"is_demo": {"$ne": True}, "$or": [{"owner_email": email}, {"owner_user_id": {"$in": list(uids)}}]}, {"_id": 0})]
    acc_ids = [a["id"] for a in accounts]
    companies = []
    async for c in raw_db.companies.find({"account_id": {"$in": acc_ids}}, {"_id": 0, "logo": 0, "signature": 0}):
        records = 0
        for coll in TENANT_COLLECTIONS:
            records += await raw_db[coll].count_documents({"company_id": c["id"]})
        companies.append({"id": c["id"], "name": c.get("name", ""), "records": records, "migrated_default": bool(c.get("migrated_default"))})
    cids = [c["id"] for c in companies]
    other = await raw_db.memberships.count_documents({"user_id": {"$in": list(uids)}, "company_id": {"$nin": cids}})
    paid = await raw_db.payments.count_documents({"account_id": {"$in": acc_ids}, "status": {"$in": ["paid", "refunded"]}})
    blocked = ""
    if email in _admin_emails() or any(a.get("is_platform_owner") for a in accounts):
        blocked = "This is the platform owner's login — it can't be reset."
    elif any(c["migrated_default"] for c in companies):
        blocked = "This login owns the main migrated company — it can't be reset."
    elif paid:
        blocked = "This account has paid subscription payments — those records must be kept."
    return {"email": email, "clerk_logins": [{"clerk_user_id": u["id"], "methods": _methods(u)} for u in clerk],
            "app_users": len(uids), "accounts": acc_ids, "companies": companies, "other_memberships": other,
            "trial_registered": bool(await raw_db.trial_registry.find_one({"email": email})), "blocked": blocked,
            "_uids": list(uids)}


async def execute_reset(email: str, actor: dict) -> dict:
    plan = await plan_reset(email)
    if plan["blocked"]:
        return plan
    uids, acc_ids, cids = plan["_uids"], plan["accounts"], [c["id"] for c in plan["companies"]]
    for cid in cids:  # the test companies and everything inside them
        for coll in TENANT_COLLECTIONS:
            await raw_db[coll].delete_many({"company_id": cid})
        for coll in ("record_history", "invites", "memberships"):
            await raw_db[coll].delete_many({"company_id": cid})
    await raw_db.companies.delete_many({"id": {"$in": cids}, "account_id": {"$in": acc_ids}})
    await raw_db.payments.delete_many({"account_id": {"$in": acc_ids}, "status": {"$nin": ["paid", "refunded"]}})
    await raw_db.accounts.delete_many({"id": {"$in": acc_ids}, "is_platform_owner": {"$ne": True}})
    await raw_db.memberships.delete_many({"user_id": {"$in": uids}})  # staff seats in other companies
    await raw_db.users.update_many({"user_id": {"$in": uids}},
                                   {"$set": {"email": "", "name": "Removed login", "deleted_at": now_iso(), "reset_of": plan["email"]}})
    await raw_db.trial_registry.delete_many({"email": plan["email"]})  # the fresh sign-up gets its own trial
    for login in plan["clerk_logins"]:
        r = await run_in_threadpool(_clerk, "DELETE", f"/users/{login['clerk_user_id']}")
        if r.status_code not in (200, 404):
            r.raise_for_status()
    await audit(actor, "login.reset", "user", plan["email"],
                f"removed {len(plan['clerk_logins'])} login(s), {len(cids)} compan(ies): {', '.join(c['name'] for c in plan['companies'])}")
    return {**plan, "done": True}


async def run_one_time_resets() -> None:
    """Background at startup: each requested reset runs once per environment and never blocks boot."""
    if not os.environ.get("CLERK_SECRET_KEY"):
        return
    for email in ONE_TIME_RESETS:
        key = f"login-reset:{email}"
        if await raw_db.maintenance_runs.find_one({"id": key}):
            continue
        try:
            res = await execute_reset(email, {"user_id": "system", "email": "one-time reset"})
            res.pop("_uids", None)
            await raw_db.maintenance_runs.insert_one({"id": key, "at": now_iso(), "result": res})
            logger.info("one-time login reset %s: %s", email, res.get("blocked") or "done")
        except Exception as exc:  # noqa: BLE001 — retried on the next start
            logger.error("one-time login reset %s failed: %s", email, exc)

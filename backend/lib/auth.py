"""Identity, platform roles, company access and subscription gate.

Platform level (db.users.platform_role):
  superadmin – the software owner (verified ADMIN_EMAIL); sees the Super Admin area
  user       – everyone else
Account level (db.accounts): one subscriber account per person who creates companies.
  It holds the entitlement (complimentary now; trial / paid in Stage 2) and status.
Company level (owner of the account = admin of every company in it; others via db.memberships):
  admin – everything in that company (costs, profit, P&L, GST, settings, team)
  staff – day-to-day work; cost / profit fields blanked in responses
"""

import os
import uuid
from datetime import datetime, timedelta, timezone

import requests
from fastapi import Depends, HTTPException, Request
from pydantic import BaseModel

from clerk_auth import require_user
from lib.db import db
from lib.tenant import set_actor, set_company

COMPANY_ROLES = ["admin", "accountant", "staff"]
RANK = {"admin": 3, "accountant": 2, "staff": 1}

# Permissions a company admin can switch on/off per person (admin always has all of them).
PERMS: dict[str, str] = {
    "view_costs": "See cost prices, margins and profit",
    "stock_edit": "Add, edit, archive and import stock items",
    "sales_delete": "Cancel bills, delete sales and archive bills",
    "manufacturing": "Manufacturing batches",
    "expenses": "Record and delete expenses",
    "reports": "P&L, GST reports and AI insights",
    "purchases": "Purchase orders and suppliers",
    "settings": "Change shop settings",
    "history": "See the change history (who changed what)",
}
ROLE_PERMS: dict[str, list[str]] = {
    "admin": list(PERMS),
    "accountant": ["view_costs", "expenses", "reports", "purchases", "history"],
    "staff": [],
}


def effective_perms(role: str, custom: list[str] | None = None) -> list[str]:
    if role == "admin":
        return list(PERMS)
    if custom is not None:
        return [p for p in PERMS if p in custom]
    return list(ROLE_PERMS.get(role, []))
ENV = "live" if os.environ.get("CLERK_PUBLISHABLE_KEY", "").startswith("pk_live_") else "preview"


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _admin_emails() -> set[str]:
    return {e.strip().lower() for e in os.environ.get("ADMIN_EMAIL", "").split(",") if e.strip()}


def _clerk_profile(user_id: str) -> dict:
    """One Clerk lookup per person (first sign-in / first time after an upgrade), never per request."""
    r = requests.get(f"https://api.clerk.com/v1/users/{user_id}", timeout=10,
                     headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "emergent-app"})
    r.raise_for_status()
    data = r.json()
    emails = data.get("email_addresses") or []
    verified = [e["email_address"].lower() for e in emails if (e.get("verification") or {}).get("status") == "verified"]
    primary = next((e for e in emails if e.get("id") == data.get("primary_email_address_id")), emails[0] if emails else {})
    name = " ".join(x for x in (data.get("first_name"), data.get("last_name")) if x) or ""
    return {"verified": verified, "email": (primary.get("email_address") or "").lower(), "name": name}


async def current_user(user: dict = Depends(require_user)) -> dict:
    """The signed-in person (no company needed). Sets platform_role once, and links a pre-created
    account (e.g. the migrated owner account) to them when its email is one of their verified emails."""
    uid = user["user_id"]
    doc = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if doc is None or not doc.get("platform_role"):
        prof = _clerk_profile(uid)
        role = "superadmin" if set(prof["verified"]) & _admin_emails() else "user"
        await db.users.update_one(
            {"user_id": uid},
            {"$set": {"platform_role": role, "env": ENV, **({"email": prof["email"]} if prof["email"] else {}),
                      **({"name": prof["name"]} if prof["name"] else {})},
             "$setOnInsert": {"user_id": uid, "created_at": now_iso()}},
            upsert=True)
        if prof["verified"]:
            await db.accounts.update_many({"owner_email": {"$in": prof["verified"]}, "owner_user_id": {"$in": [None, ""]}},
                                          {"$set": {"owner_user_id": uid}})
            await _adopt_previous_logins(uid, prof["verified"])
        doc = await db.users.find_one({"user_id": uid}, {"_id": 0})
    return doc


def _clerk_user_gone(user_id: str) -> bool:
    """True only when Clerk says this login no longer exists (deleted, or a preview login copied into Live)."""
    try:
        r = requests.get(f"https://api.clerk.com/v1/users/{user_id}", timeout=10,
                         headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "emergent-app"})
    except requests.RequestException:
        return False
    return r.status_code == 404


async def _adopt_previous_logins(uid: str, verified: list[str]) -> None:
    """Someone signs up again with the same verified email after their old login was removed
    (e.g. a Google-only login once Google sign-in was switched off): move their subscriber account,
    company memberships and Super Admin role over, so no business data is stranded on a dead login."""
    old_ids = {u["user_id"] async for u in db.users.find({"email": {"$in": verified}, "user_id": {"$ne": uid},
                                                           "deleted_at": {"$exists": False}}, {"_id": 0, "user_id": 1})}
    old_ids |= {a["owner_user_id"] async for a in db.accounts.find({"owner_email": {"$in": verified},
                                                                     "owner_user_id": {"$nin": [None, "", uid]}}, {"_id": 0, "owner_user_id": 1})}
    for old in old_ids:
        if not _clerk_user_gone(old):
            continue  # that login still works — never take over a live login
        await db.accounts.update_many({"owner_user_id": old}, {"$set": {"owner_user_id": uid}})
        async for m in db.memberships.find({"user_id": old}, {"_id": 0}):
            if not await db.memberships.find_one({"company_id": m["company_id"], "user_id": uid}):
                await db.memberships.update_one({"company_id": m["company_id"], "user_id": old}, {"$set": {"user_id": uid}})
        await db.memberships.delete_many({"user_id": old})
        await db.users.update_one({"user_id": old}, {"$set": {"merged_into": uid, "email": "", "deleted_at": now_iso()}})
        await audit({"user_id": uid, "email": verified[0]}, "login.adopt", "user", old, f"re-sign-up with verified {verified[0]}")


async def require_superadmin(user: dict = Depends(current_user)) -> dict:
    if user.get("platform_role") != "superadmin":
        raise HTTPException(status_code=403, detail="Not allowed")
    return user


GRACE = {"days": 0}  # platform grace period after expiry; kept in sync by lib/billing.get_config / save_config
DEMO_COMPANY_ID = "co-demo"


def entitlement_active(account: dict) -> bool:
    """complimentary: forever. trial / paid: until expires_at (+ grace days). Suspended: never."""
    if account.get("status", "active") != "active":
        return False
    ent = account.get("entitlement") or {}
    if ent.get("kind") == "complimentary":
        return True
    if ent.get("kind") in ("trial", "paid") and ent.get("expires_at"):
        return datetime.now(timezone.utc) <= datetime.fromisoformat(ent["expires_at"]) + timedelta(days=GRACE["days"])
    return False


async def trial_available(account: dict, user: dict) -> bool:
    if account.get("trial_used") or account.get("is_platform_owner") or (account.get("entitlement") or {}).get("kind", "none") != "none":
        return False
    email = (user.get("email") or "").lower()
    return bool(email) and not await db.trial_registry.find_one({"email": email})


async def start_trial_if_allowed(account: dict, user: dict) -> bool:
    """One trial per account and per verified email, ever (registry survives account changes)."""
    if not await trial_available(account, user):
        return False
    from lib.billing import get_config  # late import: billing imports this module
    days = (await get_config()).trial_days
    res = await db.trial_registry.update_one({"email": user["email"].lower()},
                                             {"$setOnInsert": {"email": user["email"].lower(), "account_id": account["id"], "at": now_iso()}},
                                             upsert=True)
    if res.upserted_id is None or days <= 0:
        return False
    now = datetime.now(timezone.utc)
    ent = {"kind": "trial", "plan_name": "Free trial", "note": f"{days}-day free trial", "granted_by": "trial",
           "granted_at": now.isoformat(), "started_at": now.isoformat(), "expires_at": (now + timedelta(days=days)).isoformat()}
    await db.accounts.update_one({"id": account["id"]}, {"$set": {"entitlement": ent, "trial_used": True}})
    account.update(entitlement=ent, trial_used=True)
    return True


async def get_or_create_account(user: dict) -> dict:
    # After a re-sign-up one person may own several accounts: the platform owner's / oldest one is "the" account.
    acc = await db.accounts.find_one({"owner_user_id": user["user_id"]}, {"_id": 0}, sort=[("is_platform_owner", -1), ("created_at", 1)])
    if acc:
        return acc
    acc = {"id": str(uuid.uuid4()), "owner_user_id": user["user_id"], "owner_email": user.get("email", ""),
           "name": user.get("name") or user.get("email", ""), "status": "active",
           "entitlement": {"kind": "none"}, "is_platform_owner": False, "created_at": now_iso()}
    await db.accounts.insert_one(dict(acc))
    await start_trial_if_allowed(acc, user)  # the 2-day trial starts with the verified sign-up
    return acc


async def company_access(user_id: str, company_id: str) -> tuple[dict, dict, str]:
    """(company, account, role) or 404 — never reveal companies the person can't open."""
    company = await db.companies.find_one({"id": company_id}, {"_id": 0})
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")
    account = await db.accounts.find_one({"id": company["account_id"]}, {"_id": 0}) or {}
    if company.get("is_demo"):  # everyone signed in may look around the sample company (read-only below)
        return company, account, "admin"
    if account.get("owner_user_id") == user_id:
        return company, account, "admin"
    m = await db.memberships.find_one({"company_id": company_id, "user_id": user_id}, {"_id": 0})
    if not m or m.get("role") not in COMPANY_ROLES:
        raise HTTPException(status_code=404, detail="Company not found")
    return company, account, m["role"]


async def current_member(request: Request, user: dict = Depends(current_user)) -> dict:
    """Company-scoped request: X-Company-Id must be a company this person may open, that is not
    archived, whose account is active and entitled. Scopes every shop-data query to it."""
    cid = request.headers.get("x-company-id", "")
    if not cid:
        raise HTTPException(status_code=400, detail="Select a company first")
    company, account, role = await company_access(user["user_id"], cid)
    if company.get("archived"):
        raise HTTPException(status_code=409, detail="This company is archived")
    if account.get("status", "active") != "active":
        raise HTTPException(status_code=403, detail="This account is suspended — contact support")
    if not entitlement_active(account):
        raise HTTPException(status_code=402, detail="An active subscription is needed to use this company")
    if company.get("is_demo") and request.method not in ("GET", "HEAD", "OPTIONS"):
        raise HTTPException(status_code=403, detail="The demo is read-only — start your free trial to make changes")
    custom = None
    if role != "admin":
        m = await db.memberships.find_one({"company_id": cid, "user_id": user["user_id"]}, {"_id": 0}) or {}
        custom = m.get("perms")
    set_company(cid)
    set_actor({"user_id": user["user_id"], "email": user.get("email", ""), "name": user.get("name", "")})
    return {**user, "role": role, "company_id": cid, "account_id": account["id"], "perms": effective_perms(role, custom)}


def require_role(*roles: str):
    async def check(member: dict = Depends(current_member)) -> dict:
        if member["role"] not in roles:
            raise HTTPException(status_code=403, detail="Not allowed")
        return member
    return check


require_auth = require_role(*COMPANY_ROLES)  # any member of the selected company
require_owner = require_role("admin")  # company admin


def require_perm(perm: str):
    async def check(member: dict = Depends(current_member)) -> dict:
        if perm not in member.get("perms", []):
            raise HTTPException(status_code=403, detail="You don't have permission for this — ask the company admin")
        return member
    return check

# Field-level: what staff never see (cost prices, margins, profit).
_STAFF_HIDDEN = {
    "base_cost": 0, "investment_value": 0, "closing_value": 0, "cost_of_sold": 0, "profit": 0, "cost": 0,
    "labour_cost": 0, "unit_cost": 0, "margin_pct": None, "multiplier": None, "formula_label": "", "recipe": None,
    "owner_margin_value": 0, "architect_value": 0, "loss_discount_pct": 0, "architect_pct": None, "extra_cost": 0,
}


def for_member(obj: BaseModel, member: dict):
    """Company admin gets the full record; everyone else gets cost / profit fields blanked."""
    if "view_costs" in member.get("perms", []):
        return obj
    upd = {k: v for k, v in _STAFF_HIDDEN.items() if k in type(obj).model_fields}
    if "max_discount_allowed" in type(obj).model_fields:  # staff only see the owner's cap (break-even would reveal cost)
        upd["max_discount_allowed"] = getattr(obj, "max_discount_pct", None) or 0
    return obj.model_copy(update=upd)


async def audit(actor: dict, action: str, target_type: str, target_id: str, detail: str = "", account_id: str = "") -> None:
    await db.audit_log.insert_one({
        "id": str(uuid.uuid4()), "at": now_iso(), "actor_user_id": actor.get("user_id", ""),
        "actor_email": actor.get("email", ""), "action": action, "target_type": target_type,
        "target_id": target_id, "account_id": account_id, "detail": detail,
    })

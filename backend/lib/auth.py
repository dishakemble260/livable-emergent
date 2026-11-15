"""Who may do what. Identity comes from Emergent-managed sign-in (Clerk); the role lives in db.users.

Roles (highest first):
  owner   – everything (costs, profit, P&L, GST, settings, team)
  staff   – day-to-day: bills, payments, deliveries, sales, services, customers, day close;
            cost / profit fields are blanked in every response they receive
  pending – signed up but not approved yet: no access to any shop data
"""

import os
from datetime import datetime, timezone

import requests
from fastapi import Depends, HTTPException
from pydantic import BaseModel
from pymongo import ReturnDocument

from clerk_auth import require_user
from lib.db import db

ROLES = ["owner", "staff", "pending"]
DEFAULT_ROLE = "pending"
RETIRED_ROLES: dict[str, str] = {}  # removed role -> role its people move to; keep entries
RANK = {r: len(ROLES) - i for i, r in enumerate(ROLES)}

# Which Clerk instance signed the person in: the first publish copies preview users into Live's database.
ENV = "live" if os.environ.get("CLERK_PUBLISHABLE_KEY", "").startswith("pk_live_") else "preview"
IN_ENV = {"env": {"$in": [ENV, None]}}


def effective_role(role) -> str:
    role = RETIRED_ROLES.get(role, role)
    return role if role in ROLES else DEFAULT_ROLE


async def move_retired_roles() -> None:
    for old, new in RETIRED_ROLES.items():
        await db.users.update_many({"role": old}, {"$set": {"role": new}})


def _clerk_profile(user_id: str) -> dict:
    """One Clerk lookup on first sign-in (never per request): verified-admin flag, email and name."""
    admins = {e.strip().lower() for e in os.environ.get("ADMIN_EMAIL", "").split(",") if e.strip()}
    r = requests.get(f"https://api.clerk.com/v1/users/{user_id}", timeout=10,
                     headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "emergent-app"})
    r.raise_for_status()
    data = r.json()
    emails = data.get("email_addresses") or []
    primary = next((e for e in emails if e.get("id") == data.get("primary_email_address_id")), emails[0] if emails else {})
    is_admin = any(e["email_address"].lower() in admins and (e.get("verification") or {}).get("status") == "verified" for e in emails)
    name = " ".join(x for x in (data.get("first_name"), data.get("last_name")) if x) or ""
    return {"is_admin": is_admin, "email": primary.get("email_address", ""), "name": name}


async def current_member(user: dict = Depends(require_user)) -> dict:
    uid = user["user_id"]
    member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if member is None or not member.get("role"):  # first sign-in, or a user from before roles existed
        prof = _clerk_profile(uid)
        role = "owner" if prof["is_admin"] else DEFAULT_ROLE
        await db.users.update_one({"user_id": uid, "role": {"$in": [None, ""]}}, {"$set": {"role": role}})
        member = await db.users.find_one_and_update(
            {"user_id": uid},
            {"$setOnInsert": {"user_id": uid, "role": role, "email": prof["email"], "name": prof["name"],
                              "created_at": datetime.now(timezone.utc).isoformat()}},
            upsert=True, projection={"_id": 0}, return_document=ReturnDocument.AFTER)
    if member.get("env") != ENV:
        await db.users.update_one({"user_id": uid}, {"$set": {"env": ENV}})
    return {**member, "env": ENV, "role": effective_role(member.get("role"))}


def require_role(*roles: str):
    async def check(member: dict = Depends(current_member)) -> dict:
        if member["role"] not in roles:
            raise HTTPException(status_code=403, detail="Not allowed")
        return member
    return check


require_auth = require_role("owner", "staff")  # any approved team member
require_owner = require_role("owner")

# Field-level: what staff never see (cost prices, margins, profit).
_STAFF_HIDDEN = {
    "base_cost": 0, "investment_value": 0, "closing_value": 0, "cost_of_sold": 0, "profit": 0, "cost": 0,
    "labour_cost": 0, "unit_cost": 0, "margin_pct": None, "multiplier": None, "formula_label": "", "recipe": None,
}


def for_member(obj: BaseModel, member: dict):
    """Owner gets the full record; everyone else gets cost / profit fields blanked."""
    if member["role"] == "owner":
        return obj
    return obj.model_copy(update={k: v for k, v in _STAFF_HIDDEN.items() if k in type(obj).model_fields})

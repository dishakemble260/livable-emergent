"""Safe, re-runnable upgrade from the single-shop app to companies (runs at startup).

1. Creates the platform owner's account (ADMIN_EMAIL, permanent complimentary) once.
2. Creates the first company "Liavable design studio" in it once.
3. Tags every existing shop record that has no company_id with that company (nothing is deleted).
4. Turns the old app-wide roles into memberships of that company (owner → admin, staff → staff), once per user.
5. Swaps the old single-shop unique indexes for per-company ones.
"""

import logging
import os
import uuid

from lib.auth import now_iso
from lib.tenant import TENANT_COLLECTIONS

logger = logging.getLogger(__name__)
FIRST_COMPANY = "Liavable design studio"
OLD_UNIQUE = {"products": "code", "orders": "bill_no", "settings": "id"}


async def migrate_to_companies(raw) -> None:
    admin_email = next((e.strip().lower() for e in os.environ.get("ADMIN_EMAIL", "").split(",") if e.strip()), "")
    acc = await raw.accounts.find_one({"is_platform_owner": True}, {"_id": 0})
    if not acc:
        owner = await raw.users.find_one({"email": admin_email}, {"_id": 0}) if admin_email else None
        acc = {"id": str(uuid.uuid4()), "owner_user_id": (owner or {}).get("user_id", ""), "owner_email": admin_email,
               "name": FIRST_COMPANY, "status": "active", "is_platform_owner": True, "created_at": now_iso(),
               "entitlement": {"kind": "complimentary", "note": "Platform owner — permanent, not revenue",
                               "granted_by": "system", "granted_at": now_iso(), "expires_at": None}}
        await raw.accounts.insert_one(dict(acc))
        logger.info("migration: created platform owner account %s", acc["id"])

    company = await raw.companies.find_one({"migrated_default": True}, {"_id": 0})
    if not company:
        company = {"id": str(uuid.uuid4()), "account_id": acc["id"], "name": FIRST_COMPANY, "archived": False,
                   "migrated_default": True, "created_at": now_iso()}
        await raw.companies.insert_one(dict(company))
        await raw.settings.update_many({"company_id": {"$exists": False}}, {"$set": {"shop_name": FIRST_COMPANY}})
        logger.info("migration: created first company %s", company["id"])
    cid = company["id"]

    for name in OLD_UNIQUE:  # drop single-shop unique indexes before records of a 2nd company arrive
        try:
            info = await raw[name].index_information()
            if OLD_UNIQUE[name] in info:
                await raw[name].drop_index(OLD_UNIQUE[name])
        except Exception as exc:  # collection may not exist yet
            logger.info("migration: index %s.%s: %s", name, OLD_UNIQUE[name], exc)

    for name in TENANT_COLLECTIONS:
        res = await raw[name].update_many({"company_id": {"$exists": False}}, {"$set": {"company_id": cid}})
        if res.modified_count:
            logger.info("migration: tagged %s %s records with company %s", res.modified_count, name, cid)

    async for u in raw.users.find({"legacy_migrated": {"$ne": True}}, {"_id": 0}):
        role = {"owner": "admin", "staff": "staff"}.get(u.get("role", ""))
        if role and u.get("user_id") != acc.get("owner_user_id"):
            await raw.memberships.update_one(
                {"company_id": cid, "user_id": u["user_id"]},
                {"$setOnInsert": {"company_id": cid, "user_id": u["user_id"], "role": role, "added_by": "migration",
                                  "created_at": now_iso()}}, upsert=True)
        await raw.users.update_one({"user_id": u["user_id"]}, {"$set": {"legacy_migrated": True}})

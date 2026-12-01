"""Who am I, my subscriber account, my companies, and each company's team."""

import os

import httpx

import uuid

from fastapi import APIRouter, Depends, HTTPException

from lib.auth import (DEMO_COMPANY_ID, PERMS, audit, company_access, current_member, current_user, effective_perms, entitlement_active,
                      get_or_create_account, now_iso, require_owner)
from lib.db import db
from lib.tenant import company_scope
from models.auth import DeleteMe, LogoIn, AccountOut, CompanyCreate, CompanyOut, CompanyUpdate, Entitlement, Me, MemberAdd, MemberOut, MemberRole
from models.product import OkResult

router = APIRouter(tags=["companies"])


@router.post("/me/delete", response_model=OkResult)
async def delete_my_account(body: DeleteMe, user: dict = Depends(current_user)):
    """Self-service account deletion. Business records (invoices, sales, GST data) stay with the company — required by law.
    Owners of a company must archive their companies first (their invoices are kept, read-only)."""
    if body.confirm != "DELETE":
        raise HTTPException(status_code=422, detail='Type DELETE to confirm')
    if user.get("platform_role") == "superadmin":
        raise HTTPException(status_code=409, detail="The platform owner account can't be deleted here")
    acc = await db.accounts.find_one({"owner_user_id": user["user_id"]}, {"_id": 0, "id": 1})
    if acc and await db.companies.find_one({"account_id": acc["id"], "archived": {"$ne": True}}):
        raise HTTPException(status_code=409, detail="You own active companies. Archive them first — their invoices and GST records are kept.")
    await db.memberships.delete_many({"user_id": user["user_id"]})
    await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"deleted_at": now_iso(), "email": "", "name": "Deleted user", "role": "pending"}})
    await audit(user, "account.delete", "user", user["user_id"], "self-service deletion (business records retained)", acc["id"] if acc else "")
    secret = os.environ.get("CLERK_SECRET_KEY", "")
    if secret:
        async with httpx.AsyncClient(timeout=15) as c:
            await c.delete(f"https://api.clerk.com/v1/users/{user['user_id']}", headers={"Authorization": f"Bearer {secret}"})
    return OkResult(ok=True)


@router.get("/me", response_model=Me)
async def me(user: dict = Depends(current_user)):
    return Me(user_id=user["user_id"], email=user.get("email", ""), name=user.get("name", ""),
              platform_role=user.get("platform_role", "user"))


def _account_out(acc: dict) -> AccountOut:
    return AccountOut(id=acc["id"], name=acc.get("name", ""), owner_email=acc.get("owner_email", ""), status=acc.get("status", "active"),
                      entitlement=Entitlement(**(acc.get("entitlement") or {})), entitled=entitlement_active(acc),
                      is_platform_owner=bool(acc.get("is_platform_owner")), created_at=acc.get("created_at", ""))


@router.get("/account", response_model=AccountOut)
async def my_account(user: dict = Depends(current_user)):
    return _account_out(await get_or_create_account(user))


@router.get("/companies", response_model=list[CompanyOut])
async def my_companies(user: dict = Depends(current_user)):
    uid = user["user_id"]
    accounts = {a["id"]: a async for a in db.accounts.find({}, {"_id": 0})}  # small table; filtered below
    mine = {aid for aid, a in accounts.items() if a.get("owner_user_id") == uid}
    mems = {m["company_id"]: m async for m in db.memberships.find({"user_id": uid}, {"_id": 0})}
    roles = {cid: m["role"] for cid, m in mems.items()}
    out: list[CompanyOut] = []
    async for c in db.companies.find({"$or": [{"account_id": {"$in": list(mine)}}, {"id": {"$in": list(roles)}}]}, {"_id": 0}).sort("created_at", 1):
        acc = accounts.get(c["account_id"], {})
        is_mine = c["account_id"] in mine
        if c.get("archived") and not is_mine:
            continue
        role = "admin" if is_mine else roles[c["id"]]
        out.append(CompanyOut(id=c["id"], name=c["name"], account_id=c["account_id"], role=role,
                              perms=effective_perms(role, None if is_mine else mems[c["id"]].get("perms")), is_mine=is_mine, archived=bool(c.get("archived")), created_at=c.get("created_at", ""), logo=c.get("logo", ""), signature=c.get("signature", ""),
                              usable=not c.get("archived") and entitlement_active(acc)))
    demo = await db.companies.find_one({"id": DEMO_COMPANY_ID}, {"_id": 0})
    if demo:
        out.append(CompanyOut(id=demo["id"], name=demo["name"], account_id=demo["account_id"], role="admin", perms=list(PERMS), is_mine=False, is_demo=True,
                              usable=True, created_at=demo.get("created_at", "")))
    return out


@router.post("/companies", response_model=CompanyOut)
async def create_company(body: CompanyCreate, user: dict = Depends(current_user)):
    acc = await get_or_create_account(user)
    if not entitlement_active(acc):
        raise HTTPException(status_code=402, detail="Activate a subscription to create companies")
    c = {"id": str(uuid.uuid4()), "account_id": acc["id"], "name": body.name.strip(), "archived": False, "created_at": now_iso()}
    await db.companies.insert_one(dict(c))
    with company_scope(c["id"]):
        await db.settings.update_one({"id": "global"}, {"$set": {"id": "global", "shop_name": c["name"]}}, upsert=True)
    await audit(user, "company.create", "company", c["id"], c["name"], acc["id"])
    return CompanyOut(id=c["id"], name=c["name"], account_id=acc["id"], role="admin", perms=list(PERMS), is_mine=True, usable=True,
                      created_at=c["created_at"])


@router.patch("/companies/{company_id}", response_model=CompanyOut)
async def update_company(company_id: str, body: CompanyUpdate, user: dict = Depends(current_user)):
    company, account, role = await company_access(user["user_id"], company_id)
    is_mine = account.get("owner_user_id") == user["user_id"]
    if body.archived is not None and not is_mine:
        raise HTTPException(status_code=403, detail="Only the account owner can archive a company")
    if role != "admin":
        raise HTTPException(status_code=403, detail="Not allowed")
    patch = {k: v for k, v in {"name": body.name.strip() if body.name else None, "archived": body.archived}.items() if v is not None}
    if patch:
        await db.companies.update_one({"id": company_id}, {"$set": patch})
        if "name" in patch:
            with company_scope(company_id):
                await db.settings.update_one({"id": "global"}, {"$set": {"shop_name": patch["name"]}})
        await audit(user, "company.archive" if body.archived else ("company.restore" if body.archived is False else "company.rename"),
                    "company", company_id, patch.get("name", company["name"]), account["id"])
    c = {**company, **patch}
    return CompanyOut(id=c["id"], name=c["name"], account_id=c["account_id"], role=role, perms=effective_perms(role) if role == "admin" else [],
                      is_mine=is_mine, archived=bool(c.get("archived")),
                      usable=not c.get("archived") and entitlement_active(account), created_at=c.get("created_at", ""))


# ---- team of the selected company (X-Company-Id)
async def _members(company_id: str) -> list[MemberOut]:
    company = await db.companies.find_one({"id": company_id}, {"_id": 0})
    acc = await db.accounts.find_one({"id": company["account_id"]}, {"_id": 0}) or {}
    out: list[MemberOut] = []
    owner = await db.users.find_one({"user_id": acc.get("owner_user_id")}, {"_id": 0}) if acc.get("owner_user_id") else None
    if owner:
        out.append(MemberOut(user_id=owner["user_id"], email=owner.get("email", ""), name=owner.get("name", ""), role="admin", is_account_owner=True,
                             perms=list(PERMS)))
    async for m in db.memberships.find({"company_id": company_id}, {"_id": 0}).sort("created_at", 1):
        u = await db.users.find_one({"user_id": m["user_id"]}, {"_id": 0}) or {}
        out.append(_member_out(m, u))
    return out


def _member_out(m: dict, u: dict) -> MemberOut:
    custom = m.get("perms") if m["role"] != "admin" else None
    return MemberOut(user_id=m["user_id"], email=u.get("email", ""), name=u.get("name", ""), role=m["role"],
                     perms=effective_perms(m["role"], custom), custom_perms=custom is not None)


@router.get("/company/members", response_model=list[MemberOut])
async def list_members(member: dict = Depends(require_owner)):
    return await _members(member["company_id"])


@router.post("/company/members", response_model=MemberOut)
async def add_member(body: MemberAdd, member: dict = Depends(require_owner)):
    """Add someone who has already signed up (by their sign-in email). Invites by SMS arrive in Stage 3."""
    u = await db.users.find_one({"email": body.email.strip().lower()}, {"_id": 0})
    if not u:
        raise HTTPException(status_code=404, detail="No one has signed up with that email yet — ask them to sign up first")
    acc = await db.accounts.find_one({"id": member["account_id"]}, {"_id": 0}) or {}
    if u["user_id"] == acc.get("owner_user_id"):
        raise HTTPException(status_code=409, detail="That person already owns this company")
    await db.memberships.update_one({"company_id": member["company_id"], "user_id": u["user_id"]},
                                    {"$set": {"role": body.role}, "$setOnInsert": {"company_id": member["company_id"], "user_id": u["user_id"],
                                                                                  "added_by": member["user_id"], "created_at": now_iso()}},
                                    upsert=True)
    await audit(member, "member.add", "user", u["user_id"], f"{u.get('email', '')} as {body.role}", member["account_id"])
    m = await db.memberships.find_one({"company_id": member["company_id"], "user_id": u["user_id"]}, {"_id": 0})
    return _member_out(m, u)


@router.patch("/company/members/{user_id}", response_model=MemberOut)
async def set_member_role(user_id: str, body: MemberRole, member: dict = Depends(require_owner)):
    perms = None if body.perms is None or body.role == "admin" else [p for p in PERMS if p in body.perms]
    res = await db.memberships.update_one({"company_id": member["company_id"], "user_id": user_id}, {"$set": {"role": body.role, "perms": perms}})
    if not res.matched_count:
        raise HTTPException(status_code=404, detail="Not a member of this company")
    u = await db.users.find_one({"user_id": user_id}, {"_id": 0}) or {}
    detail = f"{u.get('email', '')} → {body.role}" + (f" (custom: {', '.join(perms) or 'none'})" if perms is not None else "")
    await audit(member, "member.role", "user", user_id, detail, member["account_id"])
    m = await db.memberships.find_one({"company_id": member["company_id"], "user_id": user_id}, {"_id": 0})
    return _member_out(m, u)


@router.delete("/company/members/{user_id}", response_model=OkResult)
async def remove_member(user_id: str, member: dict = Depends(require_owner)):
    if user_id == member["user_id"]:
        raise HTTPException(status_code=409, detail="You can't remove yourself")
    res = await db.memberships.delete_one({"company_id": member["company_id"], "user_id": user_id})
    if not res.deleted_count:
        raise HTTPException(status_code=404, detail="Not a member of this company")
    await audit(member, "member.remove", "user", user_id, "", member["account_id"])
    return OkResult(ok=True)


@router.put("/company/logo", response_model=CompanyOut)
async def set_logo(body: LogoIn, member: dict = Depends(require_owner)):
    await db.companies.update_one({"id": member["company_id"]}, {"$set": {"logo": body.data_url}})
    await audit(member, "company.logo", "company", member["company_id"], "logo updated", member["account_id"])
    return (await _company_out(member))


@router.put("/company/signature", response_model=CompanyOut)
async def set_signature(body: LogoIn, member: dict = Depends(require_owner)):
    await db.companies.update_one({"id": member["company_id"]}, {"$set": {"signature": body.data_url}})
    await audit(member, "company.signature", "company", member["company_id"], "signature updated", member["account_id"])
    return await _company_out(member)


@router.delete("/company/signature", response_model=CompanyOut)
async def remove_signature(member: dict = Depends(require_owner)):
    await db.companies.update_one({"id": member["company_id"]}, {"$set": {"signature": ""}})
    await audit(member, "company.signature", "company", member["company_id"], "signature removed", member["account_id"])
    return await _company_out(member)


@router.delete("/company/logo", response_model=CompanyOut)
async def remove_logo(member: dict = Depends(require_owner)):
    await db.companies.update_one({"id": member["company_id"]}, {"$set": {"logo": ""}})
    return (await _company_out(member))


async def _company_out(member: dict) -> CompanyOut:
    c = await db.companies.find_one({"id": member["company_id"]}, {"_id": 0})
    return CompanyOut(id=c["id"], name=c["name"], account_id=c["account_id"], role=member["role"], perms=member["perms"], is_mine=True, usable=True,
                      logo=c.get("logo", ""), signature=c.get("signature", ""), created_at=c.get("created_at", ""))


_ = current_member  # re-exported dependency used by other routers

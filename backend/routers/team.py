"""Team invites (WhatsApp link), permission catalogue and the per-company change history."""

import re
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query

from lib.auth import PERMS, ROLE_PERMS, audit, current_user, now_iso, require_owner, require_perm
from lib.db import db
from models.product import OkResult
from models.team import HistoryRow, InviteAccepted, InviteCreate, InviteOut, InvitePublic, PermCatalog, PermInfo

router = APIRouter(tags=["team"])
INVITE_DAYS = 7


def _status(inv: dict) -> str:
    if inv.get("revoked"):
        return "revoked"
    if inv.get("used_by"):
        return "used"
    if datetime.fromisoformat(inv["expires_at"]) < datetime.now(timezone.utc):
        return "expired"
    return "pending"


def _invite_out(inv: dict) -> InviteOut:
    return InviteOut(token=inv["token"], company_id=inv["company_id"], company_name=inv.get("company_name", ""), name=inv["name"],
                     phone=inv["phone"], role=inv["role"], status=_status(inv), created_by_name=inv.get("created_by_name", ""),
                     created_at=inv["created_at"], expires_at=inv["expires_at"], used_by_email=inv.get("used_by_email", ""))


@router.get("/permissions", response_model=PermCatalog)
async def permission_catalog(_: dict = Depends(current_user)):
    return PermCatalog(perms=[PermInfo(key=k, label=v) for k, v in PERMS.items()], roles=ROLE_PERMS)


@router.post("/company/invites", response_model=InviteOut)
async def create_invite(body: InviteCreate, member: dict = Depends(require_owner)):
    digits = re.sub(r"\D", "", body.phone)
    if not 10 <= len(digits) <= 15:
        raise HTTPException(status_code=422, detail="Enter a valid mobile number")
    company = await db.companies.find_one({"id": member["company_id"]}, {"_id": 0})
    now = datetime.now(timezone.utc)
    inv = {"token": secrets.token_urlsafe(18), "company_id": member["company_id"], "account_id": member["account_id"],
           "company_name": company["name"], "name": body.name.strip(), "phone": digits, "role": body.role,
           "created_by": member["user_id"], "created_by_name": member.get("name") or member.get("email", ""),
           "created_at": now.isoformat(), "expires_at": (now + timedelta(days=INVITE_DAYS)).isoformat(),
           "used_by": None, "revoked": False}
    await db.invites.insert_one(dict(inv))
    await audit(member, "invite.create", "invite", inv["token"][:8], f"{inv['name']} ({digits}) as {body.role}", member["account_id"])
    return _invite_out(inv)


@router.get("/company/invites", response_model=list[InviteOut])
async def list_invites(member: dict = Depends(require_owner)):
    docs = await db.invites.find({"company_id": member["company_id"]}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return [_invite_out(d) for d in docs]


@router.delete("/company/invites/{token}", response_model=OkResult)
async def revoke_invite(token: str, member: dict = Depends(require_owner)):
    res = await db.invites.update_one({"token": token, "company_id": member["company_id"], "used_by": None}, {"$set": {"revoked": True}})
    if not res.matched_count:
        raise HTTPException(status_code=404, detail="Invite not found or already used")
    await audit(member, "invite.revoke", "invite", token[:8], "", member["account_id"])
    return OkResult(ok=True)


@router.get("/invites/{token}", response_model=InvitePublic)
async def view_invite(token: str):
    """Public: the link itself is the secret. Shows only who invited you, to which company and as what."""
    inv = await db.invites.find_one({"token": token}, {"_id": 0})
    if not inv:
        raise HTTPException(status_code=404, detail="This invite link is not valid")
    return InvitePublic(company_name=inv.get("company_name", ""), name=inv["name"], role=inv["role"],
                        invited_by=inv.get("created_by_name", ""), status=_status(inv))


@router.post("/invites/{token}/accept", response_model=InviteAccepted)
async def accept_invite(token: str, user: dict = Depends(current_user)):
    inv = await db.invites.find_one({"token": token}, {"_id": 0})
    if not inv:
        raise HTTPException(status_code=404, detail="This invite link is not valid")
    status = _status(inv)
    if status != "pending":
        raise HTTPException(status_code=409, detail=f"This invite is {status} — ask the company admin for a new link")
    company = await db.companies.find_one({"id": inv["company_id"]}, {"_id": 0})
    if not company or company.get("archived"):
        raise HTTPException(status_code=409, detail="This company is no longer available")
    acc = await db.accounts.find_one({"id": company["account_id"]}, {"_id": 0}) or {}
    if acc.get("owner_user_id") == user["user_id"]:
        raise HTTPException(status_code=409, detail="You already own this company")
    claimed = await db.invites.find_one_and_update(
        {"token": token, "used_by": None, "revoked": False},
        {"$set": {"used_by": user["user_id"], "used_by_email": user.get("email", ""), "used_at": now_iso()}})
    if not claimed:
        raise HTTPException(status_code=409, detail="This invite was just used — ask the company admin for a new link")
    await db.memberships.update_one(
        {"company_id": company["id"], "user_id": user["user_id"]},
        {"$set": {"role": inv["role"], "perms": None},
         "$setOnInsert": {"company_id": company["id"], "user_id": user["user_id"], "added_by": inv["created_by"], "created_at": now_iso()}},
        upsert=True)
    await audit(user, "invite.accept", "company", company["id"], f"{user.get('email', '')} joined as {inv['role']}", company["account_id"])
    return InviteAccepted(company_id=company["id"], company_name=company["name"], role=inv["role"])


@router.get("/history", response_model=list[HistoryRow])
async def record_history(collection: str = Query("", max_length=40), q: str = Query("", max_length=100),
                         record_id: str = Query("", max_length=80), limit: int = Query(300, ge=1, le=1000),
                         member: dict = Depends(require_perm("history"))):
    flt: dict = {"company_id": member["company_id"]}
    if collection:
        flt["collection"] = collection
    if record_id:
        flt["record_id"] = record_id
    if q.strip():
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        flt["$or"] = [{"label": rx}, {"actor_email": rx}, {"actor_name": rx}]
    docs = await db.record_history.find(flt, {"_id": 0}).sort("at", -1).to_list(limit)
    return [HistoryRow(**d) for d in docs]

"""Super Admin (platform owner): customers, entitlements, suspensions, audit log, exports."""

import io
from datetime import date, timedelta

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse

from lib.auth import audit, entitlement_active, now_iso, require_superadmin
from lib.dates import today_iso
from lib.db import db
from models.auth import AuditRow, Entitlement, SaAccountDetail, SaAccountRow, SaCompanyRow, SaEntitlementIn, SaOverview, SaStatusIn

router = APIRouter(prefix="/superadmin", tags=["superadmin"], dependencies=[Depends(require_superadmin)])


def _range(preset: str, date_from: str | None, date_to: str | None) -> tuple[str, str]:
    t = date.fromisoformat(today_iso())
    if preset == "today":
        a = t
    elif preset == "week":
        a = t - timedelta(days=t.weekday())
    elif preset == "month":
        a = t.replace(day=1)
    elif preset == "year":
        a = t.replace(month=1, day=1)
    else:
        if not date_from or not date_to:
            raise HTTPException(status_code=400, detail="Pick a from and to date")
        return date_from, date_to
    return a.isoformat(), t.isoformat()


async def _rows(q: str = "") -> list[SaAccountRow]:
    flt = {"$or": [{"name": {"$regex": q, "$options": "i"}}, {"owner_email": {"$regex": q, "$options": "i"}}]} if q else {}
    companies: dict[str, list[dict]] = {}
    async for c in db.companies.find({}, {"_id": 0, "id": 1, "account_id": 1}):
        companies.setdefault(c["account_id"], []).append(c)
    members: dict[str, set] = {}
    async for m in db.memberships.find({}, {"_id": 0, "company_id": 1, "user_id": 1}):
        members.setdefault(m["company_id"], set()).add(m["user_id"])
    out = []
    async for a in db.accounts.find(flt, {"_id": 0}).sort("created_at", -1):
        cs = companies.get(a["id"], [])
        people = set().union(*(members.get(c["id"], set()) for c in cs)) if cs else set()
        if a.get("owner_user_id"):
            people.add(a["owner_user_id"])
        out.append(SaAccountRow(id=a["id"], name=a.get("name", ""), owner_email=a.get("owner_email", ""), status=a.get("status", "active"),
                                entitlement=(a.get("entitlement") or {}).get("kind", "none"), is_platform_owner=bool(a.get("is_platform_owner")),
                                companies=len(cs), users=len(people), created_at=a.get("created_at", "")))
    return out


@router.get("/overview", response_model=SaOverview)
async def overview(preset: str = Query("month", pattern="^(today|week|month|year|custom)$"),
                   date_from: str | None = None, date_to: str | None = None):
    a, b = _range(preset, date_from, date_to)
    end = b + "T23:59:59.999999+00:00"
    accs = [x async for x in db.accounts.find({}, {"_id": 0})]
    return SaOverview(
        customers=len(accs),
        complimentary=sum(1 for x in accs if (x.get("entitlement") or {}).get("kind") == "complimentary"),
        entitled=sum(1 for x in accs if entitlement_active(x)),
        not_activated=sum(1 for x in accs if (x.get("entitlement") or {}).get("kind", "none") == "none"),
        suspended=sum(1 for x in accs if x.get("status") == "suspended"),
        companies_active=await db.companies.count_documents({"archived": {"$ne": True}}),
        companies_archived=await db.companies.count_documents({"archived": True}),
        users_total=await db.users.count_documents({}),
        new_registrations=sum(1 for x in accs if a <= x.get("created_at", "")[:10] and x.get("created_at", "") <= end),
        new_companies=await db.companies.count_documents({"created_at": {"$gte": a, "$lte": end}}),
        date_from=a, date_to=b,
    )


@router.get("/accounts", response_model=list[SaAccountRow])
async def accounts(q: str = Query("", max_length=100)):
    import re
    return await _rows(re.escape(q.strip()))


@router.get("/accounts/export")
async def export_accounts():
    rows = await _rows()
    df = pd.DataFrame([{"Customer": r.name, "Email": r.owner_email, "Status": r.status, "Plan / entitlement": r.entitlement,
                        "Platform owner": "yes" if r.is_platform_owner else "", "Companies": r.companies, "Users": r.users,
                        "Registered": r.created_at[:10]} for r in rows],
                      columns=["Customer", "Email", "Status", "Plan / entitlement", "Platform owner", "Companies", "Users", "Registered"])
    df = df.map(lambda v: f"'{v}" if isinstance(v, str) and v[:1] in ("=", "+", "-", "@") else v)  # no formulas in exports
    buf = io.BytesIO()
    with pd.ExcelWriter(buf, engine="openpyxl") as xw:
        df.to_excel(xw, index=False, sheet_name="Customers")
    buf.seek(0)
    return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f'attachment; filename="customers-{today_iso()}.xlsx"'})


async def _account(account_id: str) -> dict:
    a = await db.accounts.find_one({"id": account_id}, {"_id": 0})
    if not a:
        raise HTTPException(status_code=404, detail="Customer not found")
    return a


@router.get("/accounts/{account_id}", response_model=SaAccountDetail)
async def account_detail(account_id: str):
    a = await _account(account_id)
    row = next(r for r in await _rows() if r.id == account_id)
    comps = []
    async for c in db.companies.find({"account_id": account_id}, {"_id": 0}).sort("created_at", 1):
        n = await db.memberships.count_documents({"company_id": c["id"]})
        comps.append(SaCompanyRow(id=c["id"], name=c["name"], archived=bool(c.get("archived")), members=n + 1, created_at=c.get("created_at", "")))
    logs = [AuditRow(**x) async for x in db.audit_log.find({"account_id": account_id}, {"_id": 0}).sort("at", -1).limit(100)]
    return SaAccountDetail(account=row, entitlement=Entitlement(**(a.get("entitlement") or {})), companies=comps, audit=logs)


@router.post("/accounts/{account_id}/entitlement", response_model=SaAccountRow)
async def set_entitlement(account_id: str, body: SaEntitlementIn, admin: dict = Depends(require_superadmin)):
    a = await _account(account_id)
    if a.get("is_platform_owner") and body.kind != "complimentary":
        raise HTTPException(status_code=409, detail="The platform owner's account always stays complimentary")
    ent = {"kind": body.kind, "note": body.note, "granted_by": admin.get("email", ""), "granted_at": now_iso(), "expires_at": None}
    await db.accounts.update_one({"id": account_id}, {"$set": {"entitlement": ent}})
    await audit(admin, f"superadmin.entitlement.{body.kind}", "account", account_id, body.note, account_id)
    return next(r for r in await _rows() if r.id == account_id)


@router.post("/accounts/{account_id}/status", response_model=SaAccountRow)
async def set_status(account_id: str, body: SaStatusIn, admin: dict = Depends(require_superadmin)):
    a = await _account(account_id)
    if a.get("is_platform_owner") and body.status != "active":
        raise HTTPException(status_code=409, detail="The platform owner's account can't be suspended")
    await db.accounts.update_one({"id": account_id}, {"$set": {"status": body.status}})
    await audit(admin, f"superadmin.status.{body.status}", "account", account_id, body.reason, account_id)
    return next(r for r in await _rows() if r.id == account_id)


@router.get("/audit", response_model=list[AuditRow])
async def audit_log(limit: int = Query(200, ge=1, le=1000)):
    return [AuditRow(**x) async for x in db.audit_log.find({}, {"_id": 0}).sort("at", -1).limit(limit)]

"""Super Admin (platform owner): customers, entitlements, suspensions, audit log, exports."""

import io
from datetime import date, timedelta

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse

from lib.auth import audit, entitlement_active, now_iso, require_superadmin
from lib.billing import apply_plan, get_config, save_config
from models.billing import PlatformConfig, SaExtendIn, SaPaymentRow, SaPlanIn
from lib.dates import today_iso
from lib.db import db
from lib.login_reset import execute_reset, google_only_logins, plan_reset
from starlette.concurrency import run_in_threadpool
from models.auth import GoogleOnlyLogin, LoginResetIn, LoginResetPlan, AuditRow, Entitlement, SaAccountDetail, SaAccountRow, SaCompanyRow, SaEntitlementIn, SaOverview, SaStatusIn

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
    flt: dict = {"is_demo": {"$ne": True}}
    if q:
        flt["$or"] = [{"name": {"$regex": q, "$options": "i"}}, {"owner_email": {"$regex": q, "$options": "i"}}]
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
    accs = [x async for x in db.accounts.find({"is_demo": {"$ne": True}}, {"_id": 0})]
    real = {x["id"] for x in accs if not x.get("is_platform_owner")}
    pays = [p async for p in db.payments.find({"account_id": {"$in": list(real)}}, {"_id": 0})]
    paid = [p for p in pays if p["status"] == "paid" and a <= p.get("paid_at", "")[:10] and p.get("paid_at", "") <= end]
    by_plan: dict[str, float] = {}
    for p in paid:
        by_plan[p["plan_name"]] = round(by_plan.get(p["plan_name"], 0) + p["base"], 2)
    paid_count: dict[str, int] = {}
    for p in pays:
        if p["status"] in ("paid", "refunded"):
            paid_count[p["account_id"]] = paid_count.get(p["account_id"], 0) + 1
    kinds = [(x.get("entitlement") or {}).get("kind", "none") for x in accs]
    in_range = [p for p in pays if a <= p.get("created_at", "")[:10] and p.get("created_at", "") <= end]
    refunded = [p for p in pays if p["status"] == "refunded" and a <= p.get("refunded_at", "")[:10] and p.get("refunded_at", "") <= end]
    return SaOverview(
        active_trials=sum(1 for x, k in zip(accs, kinds) if k == "trial" and entitlement_active(x)),
        active_paid=sum(1 for x, k in zip(accs, kinds) if k == "paid" and entitlement_active(x)),
        expired=sum(1 for x, k in zip(accs, kinds) if k in ("trial", "paid") and not entitlement_active(x)),
        revenue_total=round(sum(p["base"] for p in paid), 2), gst_collected=round(sum(p["gst"] for p in paid), 2),
        collections=round(sum(p["total"] for p in paid), 2), revenue_by_plan=by_plan,
        pending_payments=sum(1 for p in in_range if p["status"] == "created"),
        failed_payments=sum(1 for p in in_range if p["status"] == "failed"),
        refunded_payments=len(refunded), refunded_amount=round(sum(p["total"] for p in refunded), 2),
        renewal_rate=round(100 * sum(1 for n in paid_count.values() if n > 1) / len(paid_count), 1) if paid_count else 0.0,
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


@router.get("/config", response_model=PlatformConfig)
async def config():
    return await get_config()


@router.put("/config", response_model=PlatformConfig)
async def put_config(body: PlatformConfig, admin: dict = Depends(require_superadmin)):
    if len({p.id for p in body.plans}) != len(body.plans) or not body.plans:
        raise HTTPException(status_code=400, detail="Each plan needs a unique id")
    await save_config(body)
    await audit(admin, "superadmin.config", "platform", "main", ", ".join(f"{p.name} ₹{p.price}" for p in body.plans) + f", GST {body.gst_pct}%, grace {body.grace_days}d")
    return body


@router.post("/accounts/{account_id}/plan", response_model=SaAccountRow)
async def assign_plan(account_id: str, body: SaPlanIn, admin: dict = Depends(require_superadmin)):
    a = await _account(account_id)
    if a.get("is_platform_owner"):
        raise HTTPException(status_code=409, detail="The platform owner's account always stays complimentary")
    plan = next((p for p in (await get_config()).plans if p.id == body.plan_id), None)
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")
    await apply_plan(account_id, plan.id, plan.name, plan.days, f"manual:{admin.get('email', '')}", body.note)
    await audit(admin, "superadmin.plan.assign", "account", account_id, f"{plan.name} (no payment) {body.note}", account_id)
    return next(r for r in await _rows() if r.id == account_id)


@router.post("/accounts/{account_id}/extend", response_model=SaAccountRow)
async def extend(account_id: str, body: SaExtendIn, admin: dict = Depends(require_superadmin)):
    a = await _account(account_id)
    ent = a.get("entitlement") or {}
    if ent.get("kind") == "complimentary":
        raise HTTPException(status_code=409, detail="Complimentary access never expires")
    await apply_plan(account_id, ent.get("plan_id", "manual"), ent.get("plan_name") or "Manual extension", body.days,
                     f"manual:{admin.get('email', '')}", body.note)
    await audit(admin, "superadmin.extend", "account", account_id, f"+{body.days} days {body.note}", account_id)
    return next(r for r in await _rows() if r.id == account_id)


async def _payment_rows(status: str = "") -> list[SaPaymentRow]:
    accs = {x["id"]: x async for x in db.accounts.find({}, {"_id": 0})}
    names: dict[str, list[str]] = {}
    async for c in db.companies.find({}, {"_id": 0, "account_id": 1, "name": 1}):
        names.setdefault(c["account_id"], []).append(c["name"])
    rows, seen = [], {}
    async for p in db.payments.find({"status": status} if status else {}, {"_id": 0}).sort("created_at", 1):
        acc = accs.get(p["account_id"], {})
        n = seen.get(p["account_id"], 0)
        if p["status"] in ("paid", "refunded"):
            seen[p["account_id"]] = n + 1
        rows.append(SaPaymentRow(**p, account_name=acc.get("name", ""), owner_email=acc.get("owner_email", ""),
                                 companies=", ".join(names.get(p["account_id"], [])), renewal="renewal" if n else "new"))
    return rows[::-1]


@router.get("/payments", response_model=list[SaPaymentRow])
async def payments(status: str = Query("", pattern="^(|created|paid|failed|cancelled|refunded)$")):
    return await _payment_rows(status)


@router.get("/payments/export")
async def export_payments():
    rows = await _payment_rows()
    df = pd.DataFrame([{"Invoice": r.invoice_no, "Customer": r.account_name, "Email": r.owner_email, "Companies": r.companies, "Plan": r.plan_name,
                        "Amount": r.base, "GST": r.gst, "Total": r.total, "Status": r.status, "New / renewal": r.renewal,
                        "Created": r.created_at[:10], "Paid": r.paid_at[:10], "Valid until": r.period_end[:10],
                        "Razorpay order": r.razorpay_order_id, "Razorpay payment": r.razorpay_payment_id, "Refunded": r.refunded_at[:10]} for r in rows])
    df = df.map(lambda v: f"'{v}" if isinstance(v, str) and v[:1] in ("=", "+", "-", "@") else v)
    buf = io.BytesIO()
    with pd.ExcelWriter(buf, engine="openpyxl") as xw:
        df.to_excel(xw, index=False, sheet_name="Payments")
    buf.seek(0)
    return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f'attachment; filename="subscription-payments-{today_iso()}.xlsx"'})


@router.get("/audit", response_model=list[AuditRow])
async def audit_log(limit: int = Query(200, ge=1, le=1000)):
    return [AuditRow(**x) async for x in db.audit_log.find({}, {"_id": 0}).sort("at", -1).limit(limit)]


@router.get("/logins/google-only", response_model=list[GoogleOnlyLogin])
async def google_only():
    """Logins created with Google that have no password — they can't sign in now that Google is off."""
    return await run_in_threadpool(google_only_logins)


@router.get("/logins/reset-plan", response_model=LoginResetPlan)
async def reset_plan(email: str = Query(..., min_length=3)):
    return await plan_reset(email)


@router.post("/logins/reset", response_model=LoginResetPlan)
async def reset_login(body: LoginResetIn, user: dict = Depends(require_superadmin)):
    if body.confirm != "RESET":
        raise HTTPException(status_code=422, detail="Type RESET to confirm")
    res = await execute_reset(body.email, user)
    if res["blocked"]:
        raise HTTPException(status_code=409, detail=res["blocked"])
    return res

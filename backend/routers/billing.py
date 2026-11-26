"""Public plan info, the subscriber's billing page, Razorpay checkout + webhook, expiry reminders."""

import asyncio
import hmac
import json
import logging
import os
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request

from lib.auth import current_user, entitlement_active, get_or_create_account, now_iso, start_trial_if_allowed, trial_available
from lib.billing import (confirm_with_gateway, get_config, mark_paid, payments_enabled, rzp, rzp_keys, valid_checkout_signature,
                         valid_webhook_signature)
from lib.db import db
from lib.email import send_email
from models.billing import (BillingDetails, BillingOut, CheckoutIn, CheckoutOut, FailIn, PaymentOut, PublicConfig, ReceiptOut,
                            VerifyIn)
from models.ops import MonthlyTrigger

router = APIRouter(tags=["billing"])
logger = logging.getLogger(__name__)
r2 = lambda v: round(v + 0.0, 2)  # noqa: E731


@router.get("/public/config", response_model=PublicConfig)
async def public_config():
    c = await get_config()
    return PublicConfig(plans=c.plans, gst_pct=c.gst_pct, trial_days=c.trial_days, support_email=c.support_email,
                        support_phone=c.support_phone, payments_enabled=payments_enabled())


@router.get("/billing", response_model=BillingOut)
async def billing(user: dict = Depends(current_user)):
    acc = await get_or_create_account(user)
    ent = acc.get("entitlement") or {}
    pays = [PaymentOut(**p) async for p in db.payments.find({"account_id": acc["id"]}, {"_id": 0}).sort("created_at", -1)]
    return BillingOut(kind=ent.get("kind", "none"), plan_name=ent.get("plan_name", ""), started_at=ent.get("started_at", ""),
                      expires_at=ent.get("expires_at"), active=entitlement_active(acc), status=acc.get("status", "active"),
                      trial_available=await trial_available(acc, user), is_platform_owner=bool(acc.get("is_platform_owner")),
                      payments_enabled=payments_enabled(), details=BillingDetails(**(acc.get("billing") or {})), payments=pays)


@router.post("/billing/start-trial", response_model=BillingOut)
async def start_trial(user: dict = Depends(current_user)):
    acc = await get_or_create_account(user)
    if not await start_trial_if_allowed(acc, user):
        raise HTTPException(status_code=409, detail="The free trial was already used for this account or email")
    return await billing(user)


@router.put("/billing/details", response_model=BillingDetails)
async def save_details(body: BillingDetails, user: dict = Depends(current_user)):
    acc = await get_or_create_account(user)
    await db.accounts.update_one({"id": acc["id"]}, {"$set": {"billing": body.model_dump()}})
    return body


@router.post("/billing/checkout", response_model=CheckoutOut)
async def checkout(body: CheckoutIn, user: dict = Depends(current_user)):
    acc = await get_or_create_account(user)
    if acc.get("is_platform_owner"):
        raise HTTPException(status_code=409, detail="Your owner account is complimentary — no payment needed")
    if acc.get("status") == "suspended":
        raise HTTPException(status_code=403, detail="This account is suspended — contact support")
    cfg = await get_config()
    plan = next((p for p in cfg.plans if p.id == body.plan_id), None)
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")
    gst = r2(plan.price * cfg.gst_pct / 100)
    total = r2(plan.price + gst)
    pid = str(uuid.uuid4())
    order = await rzp("POST", "/orders", {"amount": int(round(total * 100)), "currency": "INR", "receipt": pid[:40],
                                          "payment_capture": 1, "notes": {"account_id": acc["id"], "plan_id": plan.id}})
    await db.payments.insert_one({"id": pid, "account_id": acc["id"], "plan_id": plan.id, "plan_name": plan.name, "days": plan.days,
                                  "base": plan.price, "gst_pct": cfg.gst_pct, "gst": gst, "total": total, "status": "created",
                                  "razorpay_order_id": order["id"], "razorpay_payment_id": "", "created_at": now_iso()})
    return CheckoutOut(payment_id=pid, key_id=rzp_keys()[0], order_id=order["id"], amount_paise=int(round(total * 100)), currency="INR",
                       name=cfg.seller_name, description=f"{plan.name} plan · {plan.days} days", prefill_email=user.get("email", ""))


async def _my_payment(payment_id: str, user: dict) -> dict:
    acc = await get_or_create_account(user)
    p = await db.payments.find_one({"id": payment_id, "account_id": acc["id"]}, {"_id": 0})
    if not p:
        raise HTTPException(status_code=404, detail="Payment not found")
    return p


@router.post("/billing/verify", response_model=BillingOut)
async def verify(body: VerifyIn, user: dict = Depends(current_user)):
    p = await _my_payment(body.payment_id, user)
    if p["razorpay_order_id"] != body.razorpay_order_id or not valid_checkout_signature(body.razorpay_order_id, body.razorpay_payment_id, body.razorpay_signature):
        raise HTTPException(status_code=400, detail="Payment signature check failed — plan not activated")
    if p["status"] != "paid":
        await confirm_with_gateway(p, body.razorpay_payment_id)
    return await billing(user)


@router.post("/billing/payments/{payment_id}/failed", response_model=PaymentOut)
async def payment_failed(payment_id: str, body: FailIn, user: dict = Depends(current_user)):
    p = await _my_payment(payment_id, user)
    await db.payments.update_one({"id": payment_id, "status": "created"}, {"$set": {"status": "failed", "failure_reason": body.reason}})
    return PaymentOut(**{**p, **({"status": "failed", "failure_reason": body.reason} if p["status"] == "created" else {})})


@router.post("/billing/payments/{payment_id}/cancel", response_model=PaymentOut)
async def payment_cancelled(payment_id: str, user: dict = Depends(current_user)):
    p = await _my_payment(payment_id, user)
    await db.payments.update_one({"id": payment_id, "status": "created"}, {"$set": {"status": "cancelled"}})
    return PaymentOut(**{**p, **({"status": "cancelled"} if p["status"] == "created" else {})})


@router.get("/billing/payments/{payment_id}/receipt", response_model=ReceiptOut)
async def receipt(payment_id: str, user: dict = Depends(current_user)):
    p = await _my_payment(payment_id, user)
    if p["status"] not in ("paid", "refunded"):
        raise HTTPException(status_code=409, detail="A receipt is available once the payment is complete")
    acc = await get_or_create_account(user)
    return await build_receipt(p, acc)


async def build_receipt(p: dict, acc: dict) -> ReceiptOut:
    cfg = await get_config()
    b = acc.get("billing") or {}
    inter = bool(cfg.seller_state and b.get("state") and cfg.seller_state.strip().lower() != b["state"].strip().lower())
    half = r2(p["gst"] / 2)
    return ReceiptOut(payment=PaymentOut(**p), seller_name=cfg.seller_name, seller_gstin=cfg.seller_gstin, seller_address=cfg.seller_address,
                      seller_state=cfg.seller_state, support_email=cfg.support_email, support_phone=cfg.support_phone, sac=cfg.sac,
                      buyer_name=b.get("business_name") or acc.get("name", ""), buyer_email=acc.get("owner_email", ""),
                      buyer_gstin=b.get("gstin", ""), buyer_state=b.get("state", ""),
                      cgst=0 if inter else half, sgst=0 if inter else r2(p["gst"] - half), igst=p["gst"] if inter else 0)


@router.post("/billing/webhook")
async def webhook(request: Request):
    """Razorpay → us. Signed with RAZORPAY_WEBHOOK_SECRET; duplicate deliveries are ignored."""
    body = await request.body()
    if not valid_webhook_signature(body, request.headers.get("x-razorpay-signature", "")):
        raise HTTPException(status_code=400, detail="Bad signature")
    event_id = request.headers.get("x-razorpay-event-id", "")
    if event_id:
        res = await db.webhook_events.update_one({"id": event_id}, {"$setOnInsert": {"id": event_id, "at": now_iso()}}, upsert=True)
        if res.upserted_id is None:
            return {"ok": True, "duplicate": True}
    evt = json.loads(body)
    kind = evt.get("event", "")
    pay = ((evt.get("payload") or {}).get("payment") or {}).get("entity") or {}
    refund = ((evt.get("payload") or {}).get("refund") or {}).get("entity") or {}
    if kind in ("payment.captured", "order.paid") and pay.get("order_id"):
        p = await db.payments.find_one({"razorpay_order_id": pay["order_id"]}, {"_id": 0})
        if p and int(pay.get("amount", 0)) == int(round(p["total"] * 100)):
            await mark_paid(p["id"], pay.get("id", ""), pay.get("method", ""))
    elif kind == "payment.failed" and pay.get("order_id"):
        await db.payments.update_one({"razorpay_order_id": pay["order_id"], "status": "created"},
                                     {"$set": {"status": "failed", "failure_reason": pay.get("error_description", "")}})
    elif kind.startswith("refund.") and refund.get("payment_id"):
        await db.payments.update_one({"razorpay_payment_id": refund["payment_id"]},
                                     {"$set": {"status": "refunded", "refunded_at": now_iso()}})
    return {"ok": True}


async def _send_reminders() -> int:
    now = datetime.now(timezone.utc)
    cfg = await get_config()
    sent = 0
    async for a in db.accounts.find({"entitlement.kind": {"$in": ["trial", "paid"]}, "status": "active"}, {"_id": 0}):
        ent = a["entitlement"]
        exp = datetime.fromisoformat(ent["expires_at"]) if ent.get("expires_at") else None
        window = timedelta(days=1 if ent["kind"] == "trial" else 3)
        if not exp or not (now < exp <= now + window) or a.get("reminded_for") == ent["expires_at"] or not a.get("owner_email"):
            continue
        what = "free trial" if ent["kind"] == "trial" else f"{ent.get('plan_name', '')} plan"
        html = (f"<p>Hello {a.get('name', '')},</p><p>Your Bill2Stock {what} ends on <b>{exp.strftime('%d %b %Y, %H:%M')} UTC</b>.</p>"
                f"<p>Renew from <b>Billing</b> in the app to keep working without interruption. Your data is always kept.</p>"
                f"<p>Questions? {cfg.support_email} {cfg.support_phone}</p>")
        try:
            await send_email(to=a["owner_email"], subject=f"Your {what} ends soon", html=html)
            await db.accounts.update_one({"id": a["id"]}, {"$set": {"reminded_for": ent["expires_at"]}})
            sent += 1
        except Exception as exc:  # one failed email must not stop the rest
            logger.warning("reminder to %s failed: %s", a["owner_email"], exc)
    return sent


@router.post("/cron/billing-reminders", response_model=MonthlyTrigger)
async def cron_billing_reminders(request: Request):
    secret = os.environ.get("WEBHOOK_CRON_SECRET", "")
    auth = request.headers.get("authorization", "")
    token = auth[7:] if auth.lower().startswith("bearer ") else ""
    if not secret or not token or not hmac.compare_digest(token, secret):
        raise HTTPException(status_code=401, detail="Unauthorized")
    asyncio.create_task(_send_reminders())  # ack fast; reminders are idempotent per expiry date
    return MonthlyTrigger(started=True, period=now_iso()[:10], message="Reminder run started")

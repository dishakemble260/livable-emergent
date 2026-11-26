"""Plans, trials and Razorpay payments. A plan only activates from a server-verified payment
(signature + Razorpay's own payment record, or a signed webhook) — never from the browser alone."""

import hashlib
import hmac
import logging
import os
import uuid
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import HTTPException
from pymongo import ReturnDocument

from lib.auth import GRACE, now_iso
from lib.db import db
from models.billing import PlatformConfig

logger = logging.getLogger(__name__)
RZP = "https://api.razorpay.com/v1"
DEFAULT_CONFIG = PlatformConfig(
    plans=[{"id": "monthly", "name": "Monthly", "price": 999, "days": 30},
           {"id": "quarterly", "name": "Quarterly", "price": 2600, "days": 90},
           {"id": "yearly", "name": "Yearly", "price": 10999, "days": 365}],
    support_email="soujanyastirlapur08@gmail.com",
)


async def get_config() -> PlatformConfig:
    doc = await db.platform_config.find_one({"id": "main"}, {"_id": 0, "id": 0})
    cfg = PlatformConfig(**{**DEFAULT_CONFIG.model_dump(), **(doc or {})})
    GRACE["days"] = cfg.grace_days
    return cfg


async def save_config(cfg: PlatformConfig) -> PlatformConfig:
    await db.platform_config.update_one({"id": "main"}, {"$set": {"id": "main", **cfg.model_dump()}}, upsert=True)
    GRACE["days"] = cfg.grace_days
    return cfg


def rzp_keys() -> tuple[str, str]:
    return os.environ.get("RAZORPAY_KEY_ID", ""), os.environ.get("RAZORPAY_KEY_SECRET", "")


def payments_enabled() -> bool:
    k, s = rzp_keys()
    return bool(k and s)


async def rzp(method: str, path: str, json: dict | None = None) -> dict:
    key, secret = rzp_keys()
    if not (key and secret):
        raise HTTPException(status_code=503, detail="Online payments aren't set up yet — contact support")
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.request(method, RZP + path, auth=(key, secret), json=json)
    if r.status_code >= 400:
        logger.warning("razorpay %s %s -> %s %s", method, path, r.status_code, r.text[:300])
        raise HTTPException(status_code=502, detail="The payment gateway rejected the request — please try again")
    return r.json()


def valid_checkout_signature(order_id: str, payment_id: str, signature: str) -> bool:
    _, secret = rzp_keys()
    expected = hmac.new(secret.encode(), f"{order_id}|{payment_id}".encode(), hashlib.sha256).hexdigest()
    return bool(secret) and hmac.compare_digest(expected, signature)


def valid_webhook_signature(body: bytes, signature: str) -> bool:
    secret = os.environ.get("RAZORPAY_WEBHOOK_SECRET", "")
    expected = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return bool(secret) and hmac.compare_digest(expected, signature or "")


def _parse(ts: str | None) -> datetime | None:
    return datetime.fromisoformat(ts) if ts else None


async def apply_plan(account_id: str, plan_id: str, plan_name: str, days: int, source: str, note: str = "") -> tuple[str, str]:
    """Start or extend a paid plan. Renewals / plan changes stack after the current paid or trial period."""
    acc = await db.accounts.find_one({"id": account_id}, {"_id": 0}) or {}
    ent = acc.get("entitlement") or {}
    now = datetime.now(timezone.utc)
    start = now
    if ent.get("kind") in ("paid", "trial") and (_parse(ent.get("expires_at")) or now) > now:
        start = _parse(ent["expires_at"])
    end = start + timedelta(days=days)
    await db.accounts.update_one({"id": account_id}, {"$set": {"entitlement": {
        "kind": "paid", "plan_id": plan_id, "plan_name": plan_name, "note": note, "granted_by": source,
        "granted_at": now_iso(), "started_at": ent.get("started_at") if ent.get("kind") == "paid" and start > now else now.isoformat(),
        "expires_at": end.isoformat()}}})
    return start.isoformat(), end.isoformat()


async def mark_paid(payment_id: str, rzp_payment_id: str, method: str) -> bool:
    """Idempotent: only the first call for a payment activates the plan."""
    p = await db.payments.find_one_and_update(
        {"id": payment_id, "status": {"$in": ["created", "failed", "cancelled"]}},
        {"$set": {"status": "paid", "razorpay_payment_id": rzp_payment_id, "method": method, "paid_at": now_iso(), "failure_reason": ""}},
        projection={"_id": 0}, return_document=ReturnDocument.AFTER)
    if not p:
        return False
    seq = await db.counters.find_one_and_update({"id": "subscription_invoice"}, {"$inc": {"seq": 1}}, upsert=True,
                                                return_document=ReturnDocument.AFTER)
    start, end = await apply_plan(p["account_id"], p["plan_id"], p["plan_name"], p["days"], "payment")
    await db.payments.update_one({"id": payment_id}, {"$set": {"invoice_no": f"SUB-{seq['seq']:05d}", "period_start": start, "period_end": end}})
    await db.audit_log.insert_one({"id": str(uuid.uuid4()), "at": now_iso(), "actor_user_id": "", "actor_email": "razorpay",
                                   "action": "payment.paid", "target_type": "payment", "target_id": payment_id,
                                   "account_id": p["account_id"], "detail": f"{p['plan_name']} ₹{p['total']}"})
    return True


async def confirm_with_gateway(payment: dict, rzp_payment_id: str) -> None:
    """Fetch the payment from Razorpay itself, check order and amount, capture if needed, then mark paid."""
    rp = await rzp("GET", f"/payments/{rzp_payment_id}")
    expected = int(round(payment["total"] * 100))
    if rp.get("order_id") != payment["razorpay_order_id"] or int(rp.get("amount", 0)) != expected:
        raise HTTPException(status_code=400, detail="Payment doesn't match this order")
    if rp.get("status") == "authorized":
        rp = await rzp("POST", f"/payments/{rzp_payment_id}/capture", {"amount": expected, "currency": "INR"})
    if rp.get("status") != "captured":
        raise HTTPException(status_code=409, detail=f"Payment is {rp.get('status', 'not complete')} — not activated")
    await mark_paid(payment["id"], rzp_payment_id, rp.get("method", ""))

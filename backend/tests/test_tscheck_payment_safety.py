"""Payment safety without gateway keys: Razorpay keys aren't configured, so checkout -> 503,
verify with a made-up signature for an existing payment -> 400 (bad signature) / 404 (unknown
payment id), and the webhook with a bad X-Razorpay-Signature -> 400. No plan gets activated.
"""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def test_checkout_503_without_keys():
    tokens = get_tokens()
    h = auth_headers(tokens, "pending")
    r = httpx.post(f"{API}/billing/checkout", json={"plan_id": "monthly"}, headers=h, timeout=30)
    assert r.status_code == 503, r.text


def test_verify_unknown_payment_id_404():
    tokens = get_tokens()
    h = auth_headers(tokens, "pending")
    r = httpx.post(f"{API}/billing/verify", headers=h, timeout=30, json={
        "payment_id": "tscheck-fake-payment-id", "razorpay_order_id": "order_fake",
        "razorpay_payment_id": "pay_fake", "razorpay_signature": "deadbeef"})
    assert r.status_code == 404, r.text

    # billing/entitlement unaffected (still trial, not paid)
    b = httpx.get(f"{API}/billing", headers=h, timeout=30).json()
    assert b["kind"] != "paid", b


def test_webhook_bad_signature_400():
    r = httpx.post(f"{API}/billing/webhook", timeout=30,
                   headers={"X-Razorpay-Signature": "not-a-real-signature", "Content-Type": "application/json"},
                   content=b'{"event": "payment.captured", "payload": {"payment": {"entity": {"order_id": "order_fake", "amount": 99900}}}}')
    assert r.status_code == 400, r.text

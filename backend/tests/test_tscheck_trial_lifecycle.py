"""2-day free trial: pending's account auto-starts a trial on first visit (via clerk_tokens.py
reset), /api/billing shows kind=trial with expires_at, a repeat POST /billing/start-trial -> 409,
and the trial lets them create+open a company.
"""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def test_pending_has_active_trial():
    tokens = get_tokens()
    h = auth_headers(tokens, "pending")
    r = httpx.get(f"{API}/billing", headers=h, timeout=30)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["kind"] == "trial", body
    assert body["active"] is True, body
    assert body["expires_at"], body


def test_repeat_start_trial_rejected():
    tokens = get_tokens()
    h = auth_headers(tokens, "pending")
    r = httpx.post(f"{API}/billing/start-trial", headers=h, timeout=30)
    assert r.status_code == 409, r.text


def test_pending_can_create_and_open_company_during_trial():
    tokens = get_tokens()
    h = auth_headers(tokens, "pending")
    r = httpx.post(f"{API}/companies", json={"name": "tscheck-trial-co"}, headers=h, timeout=30)
    assert r.status_code == 200, r.text
    co = r.json()
    try:
        assert co["usable"] is True, co
        h2 = {**h, "X-Company-Id": co["id"]}
        r2 = httpx.get(f"{API}/products", headers=h2, timeout=30)
        assert r2.status_code == 200, r2.text
    finally:
        httpx.patch(f"{API}/companies/{co['id']}", json={"archived": True}, headers=h, timeout=30)

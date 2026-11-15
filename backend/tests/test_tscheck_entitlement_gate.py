"""Entitlement gate and no free loophole: POST /api/companies with the 'pending'
(not-activated) token returns 402.
"""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def test_pending_create_company_402():
    tokens = get_tokens()
    h = auth_headers(tokens, "pending")
    r = httpx.post(f"{API}/companies", json={"name": "tscheck-pending-co"}, headers=h, timeout=30)
    assert r.status_code == 402, r.text


def test_pending_account_not_entitled():
    tokens = get_tokens()
    h = auth_headers(tokens, "pending")
    r = httpx.get(f"{API}/account", headers=h, timeout=30)
    assert r.status_code == 200, r.text
    assert r.json()["entitled"] is False

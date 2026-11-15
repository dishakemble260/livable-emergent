"""Unapproved sign-ups see no data: /api/products 403, /api/me reports role 'pending'."""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def test_pending_me_role():
    tokens = get_tokens()
    h = auth_headers(tokens, "pending")
    r = httpx.get(f"{API}/me", headers=h, timeout=30)
    assert r.status_code == 200, r.text
    assert r.json()["role"] == "pending"


def test_pending_products_forbidden():
    tokens = get_tokens()
    h = auth_headers(tokens, "pending")
    r = httpx.get(f"{API}/products", headers=h, timeout=30)
    assert r.status_code == 403, r.text

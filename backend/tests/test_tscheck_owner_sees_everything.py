"""Owner sees everything: /api/me role=owner, /api/users lists 3 test users,
owner sees real base_cost/profit on /api/products.
"""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def test_owner_me_role():
    tokens = get_tokens()
    r = httpx.get(f"{API}/me", headers=auth_headers(tokens, "owner"), timeout=30)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["role"] == "owner", body
    assert body["email"] == "owner+clerk_test@example.com"


def test_owner_sees_users_and_cost_fields():
    tokens = get_tokens()
    h = auth_headers(tokens, "owner")
    r = httpx.get(f"{API}/users", headers=h, timeout=30)
    assert r.status_code == 200, r.text
    users = r.json()["users"]
    emails = {u["email"] for u in users}
    assert {"owner+clerk_test@example.com", "staff+clerk_test@example.com", "pending+clerk_test@example.com"} <= emails

    r2 = httpx.get(f"{API}/products", headers=h, timeout=30)
    assert r2.status_code == 200, r2.text
    products = r2.json()
    assert any(p["base_cost"] > 0 for p in products), "owner should see non-zero base_cost somewhere"

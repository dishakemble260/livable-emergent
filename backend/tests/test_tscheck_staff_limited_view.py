"""Staff get a limited view: products API masks base_cost/profit but keeps mrp.
UI column/nav visibility is covered by a browser check.
"""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def test_staff_products_masked_cost_real_mrp():
    tokens = get_tokens()
    h = auth_headers(tokens, "staff")
    r = httpx.get(f"{API}/products", headers=h, timeout=30)
    assert r.status_code == 200, r.text
    products = r.json()
    assert len(products) > 0
    assert all(p["base_cost"] == 0 and p["profit"] == 0 for p in products)
    assert any(p["mrp"] > 0 for p in products)


def test_staff_me_role():
    tokens = get_tokens()
    h = auth_headers(tokens, "staff")
    r = httpx.get(f"{API}/me", headers=h, timeout=30)
    assert r.status_code == 200, r.text
    assert r.json()["role"] == "staff"

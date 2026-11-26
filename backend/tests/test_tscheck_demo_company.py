"""Read-only demo company: any signed-in user sees co-demo on /companies and can read it, but
every write (expenses/products/settings) is rejected 403; it never shows up in the Super Admin
customer list.
"""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"
DEMO_ID = "co-demo"


def test_any_signed_in_user_sees_demo_company():
    tokens = get_tokens()
    for role in ("owner", "staff", "pending", "other"):
        h = auth_headers(tokens, role)
        r = httpx.get(f"{API}/companies", headers=h, timeout=30)
        assert r.status_code == 200, r.text
        rows = r.json()
        demo = next((c for c in rows if c["id"] == DEMO_ID), None)
        assert demo is not None, f"{role}: demo company missing from {rows}"
        assert demo["is_demo"] is True
        assert "Demo Furnishings" in demo["name"]


def test_demo_company_read_only():
    tokens = get_tokens()
    h = {**auth_headers(tokens, "pending"), "X-Company-Id": DEMO_ID}

    r = httpx.get(f"{API}/products", headers=h, timeout=30)
    assert r.status_code == 200, r.text
    assert len(r.json()) >= 1

    r2 = httpx.post(f"{API}/expenses", headers=h, timeout=30, json={"category": "tscheck-demo-write", "amount": 10})
    assert r2.status_code == 403, r2.text

    r3 = httpx.post(f"{API}/products", headers=h, timeout=30,
                    json={"name": "tscheck-demo-product", "division": "fabric", "unit": "mtr", "in_qty": 1,
                          "base_cost": 10, "min_stock": 1, "hsn": "5407"})
    assert r3.status_code == 403, r3.text

    r4 = httpx.put(f"{API}/settings", headers=h, timeout=30, json={"shop_name": "tscheck-hacked"})
    assert r4.status_code == 403, r4.text


def test_demo_hidden_from_superadmin_customers():
    tokens = get_tokens()
    h = auth_headers(tokens, "super")
    rows = httpx.get(f"{API}/superadmin/accounts", headers=h, timeout=30).json()
    assert not any(r["id"] == "acc-demo" for r in rows), rows

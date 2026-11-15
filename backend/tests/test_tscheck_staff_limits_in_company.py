"""Staff limits still hold inside a company: GET /api/reports/pnl -> 403 for staff;
GET /api/products returns base_cost 0 but a real mrp for staff.
"""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def _h(tokens, role, company_id):
    return {**auth_headers(tokens, role), "X-Company-Id": company_id}


def test_staff_pnl_403():
    tokens = get_tokens()
    h = _h(tokens, "staff", tokens["company_main"])
    r = httpx.get(f"{API}/reports/pnl?period=month", headers=h, timeout=30)
    assert r.status_code == 403, r.text


def test_staff_products_masked_cost_real_mrp():
    tokens = get_tokens()
    h = _h(tokens, "staff", tokens["company_main"])
    r = httpx.get(f"{API}/products", headers=h, timeout=30)
    assert r.status_code == 200, r.text
    products = r.json()
    assert len(products) > 0
    assert all(p["base_cost"] == 0 and p["profit"] == 0 for p in products)
    assert any(p["mrp"] > 0 for p in products)

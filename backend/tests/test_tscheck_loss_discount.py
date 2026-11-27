"""Max discount / loss warning on bills: a discount that sells below base cost returns 409 LOSS
unless allow_loss=true is sent (and the caller is an admin-capable member)."""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def _h(tokens, role, company_id):
    return {**auth_headers(tokens, role), "X-Company-Id": company_id}


def test_order_below_cost_requires_allow_loss():
    tokens = get_tokens()
    h = _h(tokens, "other", tokens["company_other"])

    products = httpx.get(f"{API}/products", headers=h, timeout=30).json()
    item = next(p for p in products if p["code"] == "TESTLDS901")
    assert item["base_cost"] == 100
    assert item["max_discount_allowed"] == 20

    # mrp 177, base_cost 100. A huge discount (e.g. 60%) prices well below cost.
    body = {
        "customer_name": "tscheck-loss-cust", "customer_phone": "9000099001",
        "goods": [{"product_id": item["id"], "qty": 1, "discount_pct": 60}],
        "services": [], "gst_invoice": False, "gst_mode": "exclusive",
    }
    r = httpx.post(f"{API}/orders", json=body, headers=h, timeout=30)
    assert r.status_code == 409, r.text
    assert "LOSS" in r.json()["detail"]

    # with allow_loss=true it succeeds (other test user has owner-level perms on own company)
    body2 = {**body, "allow_loss": True}
    r2 = httpx.post(f"{API}/orders", json=body2, headers=h, timeout=30)
    assert r2.status_code == 200, r2.text
    order = r2.json()
    try:
        assert order["bill_no"].startswith("INV-")
    finally:
        httpx.delete(f"{API}/orders/{order['id']}", headers=h, timeout=30)

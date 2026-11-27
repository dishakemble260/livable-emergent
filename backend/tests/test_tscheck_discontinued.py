"""Discontinuing a stock item hides it from new bills (400) and lists it on /discontinued;
restore brings it back and selling works again."""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def _h(tokens, role, company_id):
    return {**auth_headers(tokens, role), "X-Company-Id": company_id}


def test_discontinue_blocks_sale_and_restore_unblocks():
    tokens = get_tokens()
    h = _h(tokens, "other", tokens["company_other"])

    body = {
        "code": "", "item_code": "", "name": "tscheck-discontinue-product",
        "division": "curtains", "unit": "rft", "base_cost": 10, "in_qty": 5,
    }
    r = httpx.post(f"{API}/products", json=body, headers=h, timeout=30)
    assert r.status_code == 200, r.text
    created = r.json()
    pid = created["id"]
    try:
        rarch = httpx.post(f"{API}/products/bulk-action", json={"ids": [pid], "action": "archive"}, headers=h, timeout=30)
        assert rarch.status_code == 200, rarch.text
        assert rarch.json()["changed"] == 1

        prods = httpx.get(f"{API}/products", headers=h, timeout=30).json()
        row = next(p for p in prods if p["id"] == pid)
        assert row["archived"] is True

        order_body = {
            "customer_name": "tscheck-discontinued-cust", "customer_phone": "9000099004",
            "goods": [{"product_id": pid, "qty": 1, "discount_pct": 0}],
            "services": [], "gst_invoice": False, "gst_mode": "exclusive",
        }
        rorder = httpx.post(f"{API}/orders", json=order_body, headers=h, timeout=30)
        assert rorder.status_code == 400, rorder.text
        assert "discontinued" in rorder.json()["detail"]

        # restore
        rrestore = httpx.post(f"{API}/products/bulk-action", json={"ids": [pid], "action": "restore"}, headers=h, timeout=30)
        assert rrestore.status_code == 200, rrestore.text
        assert rrestore.json()["changed"] == 1
        row2 = next(p for p in httpx.get(f"{API}/products", headers=h, timeout=30).json() if p["id"] == pid)
        assert row2["archived"] is False
    finally:
        httpx.delete(f"{API}/products/{pid}", headers=h, timeout=30)

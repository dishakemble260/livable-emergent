"""Quotation -> invoice: save as quotation does not touch stock; convert creates an invoice,
marks the quotation converted+linked; converting again returns 409."""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def _h(tokens, role, company_id):
    return {**auth_headers(tokens, role), "X-Company-Id": company_id}


def test_quotation_convert_once_then_409():
    tokens = get_tokens()
    h = _h(tokens, "other", tokens["company_other"])

    products = httpx.get(f"{API}/products", headers=h, timeout=30).json()
    item = next(p for p in products if p["code"] == "TESTLDS901")
    closing_before = item["closing_qty"]

    body = {
        "customer_name": "tscheck-quote-cust", "customer_phone": "9000099002",
        "goods": [{"product_id": item["id"], "qty": 1, "discount_pct": 0}],
        "services": [], "gst_invoice": False, "gst_mode": "exclusive",
    }
    r = httpx.post(f"{API}/quotations", json=body, headers=h, timeout=30)
    assert r.status_code == 200, r.text
    q = r.json()
    assert q["quote_no"].startswith("QT-")
    assert q["status"] == "open"

    products_after = httpx.get(f"{API}/products", headers=h, timeout=30).json()
    item_after = next(p for p in products_after if p["code"] == "TESTLDS901")
    assert item_after["closing_qty"] == closing_before, "quotation must not touch stock"

    order_id = None
    try:
        rc = httpx.post(f"{API}/quotations/{q['id']}/convert", json={"advance_paid": 0, "advance_mode": "cash", "allow_loss": False},
                        headers=h, timeout=30)
        assert rc.status_code == 200, rc.text
        order = rc.json()
        order_id = order["id"]
        assert order["bill_no"].startswith("INV-")

        qdoc = httpx.get(f"{API}/quotations/{q['id']}", headers=h, timeout=30).json()
        assert qdoc["status"] == "converted"
        assert qdoc["order_id"] == order_id

        rc2 = httpx.post(f"{API}/quotations/{q['id']}/convert", json={"advance_paid": 0, "advance_mode": "cash", "allow_loss": False},
                         headers=h, timeout=30)
        assert rc2.status_code == 409, rc2.text
    finally:
        if order_id:
            httpx.delete(f"{API}/orders/{order_id}", headers=h, timeout=30)

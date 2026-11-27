"""Customer GST reuse: a saved phone autofills GSTIN server-side via customer-profiles;
an invalid GSTIN on a GST invoice bill returns 422."""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def _h(tokens, role, company_id):
    return {**auth_headers(tokens, role), "X-Company-Id": company_id}


def test_saved_customer_gstin_lookup_and_invalid_gstin_rejected():
    tokens = get_tokens()
    h = _h(tokens, "other", tokens["company_other"])

    profiles = httpx.get(f"{API}/customer-profiles", headers=h, timeout=30).json()
    seeded = next((p for p in profiles if p["phone"] == "9000000001"), None)
    assert seeded is not None, "seeded customer profile with phone 9000000001 missing"
    assert seeded["gstin"] == "29ABCDE1234F1Z5"
    assert seeded["registered"] is True

    item = next(p for p in httpx.get(f"{API}/products", headers=h, timeout=30).json() if p["code"] == "TESTLDS901")
    body = {
        "customer_name": "tscheck-badgstin-cust", "customer_phone": "9000099003",
        "goods": [{"product_id": item["id"], "qty": 1, "discount_pct": 0}],
        "services": [], "gst_invoice": True, "gst_mode": "exclusive", "customer_gstin": "NOTAGSTIN",
    }
    r = httpx.post(f"{API}/orders", json=body, headers=h, timeout=30)
    assert r.status_code == 422, r.text
    assert "GSTIN" in r.json()["detail"]

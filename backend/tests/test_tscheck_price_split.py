"""Price split on stock items: base cost + margin% + architect% then GST% gives the
before-GST / GST amount / final price split (100 + 40% margin + 10% architect, 18% GST ->
150 / 27 / 177), as surfaced in the stock list and product dialog."""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def _h(tokens, role, company_id):
    return {**auth_headers(tokens, role), "X-Company-Id": company_id}


def test_seeded_product_price_split_matches_formula():
    tokens = get_tokens()
    h = _h(tokens, "other", tokens["company_other"])

    products = httpx.get(f"{API}/products", headers=h, timeout=30).json()
    item = next(p for p in products if p["code"] == "TESTLDS901")

    assert item["base_cost"] == 100
    assert item["margin_pct"] == 40
    assert item["architect_pct"] == 10
    assert item["gst_pct"] == 18
    assert item["max_discount_allowed"] == 20

    before_gst = item["base_cost"] * (1 + item["margin_pct"] / 100 + item["architect_pct"] / 100)
    gst_amount = before_gst * item["gst_pct"] / 100
    final_price = before_gst + gst_amount

    assert round(before_gst, 2) == 150.00
    assert round(gst_amount, 2) == 27.00
    assert round(final_price, 2) == 177.00
    assert round(item["mrp"], 2) == 177.00

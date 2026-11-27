"""Permissions and isolation: staff in the main company cannot create assets (403) and
sees max_discount_allowed=0 with no cost fields; the main company cannot look up
Other Test Co's codes (404, data isolated per company)."""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def _h(tokens, role, company_id):
    return {**auth_headers(tokens, role), "X-Company-Id": company_id}


def test_staff_cannot_create_asset_and_has_no_cost_fields():
    tokens = get_tokens()
    staff_h = _h(tokens, "staff", tokens["company_main"])

    r = httpx.post(f"{API}/assets", json={"kind": "asset", "name": "tscheck-staff-asset", "value": 100}, headers=staff_h, timeout=30)
    assert r.status_code == 403, r.text

    products = httpx.get(f"{API}/products", headers=staff_h, timeout=30).json()
    assert len(products) > 0
    for p in products:
        assert p["max_discount_allowed"] in (0, 0.0)
        assert p["base_cost"] == 0
        assert p.get("owner_margin_value", 0) == 0


def test_main_company_cannot_lookup_other_company_codes():
    tokens = get_tokens()
    owner_h = _h(tokens, "owner", tokens["company_main"])

    r = httpx.get(f"{API}/lookup", params={"code": "TESTLDS901"}, headers=owner_h, timeout=30)
    assert r.status_code == 404, r.text

    other_h = _h(tokens, "other", tokens["company_other"])
    r2 = httpx.get(f"{API}/lookup", params={"code": "TESTLDS901"}, headers=other_h, timeout=30)
    assert r2.status_code == 200, r2.text
    assert r2.json()["code"] == "TESTLDS901"

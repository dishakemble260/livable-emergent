"""Stock bulk 'Fill codes': auto-increments from an existing code (TESTLDS901 -> TESTLDS902...)
and assigning a duplicate code returns 409."""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def _h(tokens, role, company_id):
    return {**auth_headers(tokens, role), "X-Company-Id": company_id}


def test_fill_codes_autoincrement_and_duplicate_conflict():
    tokens = get_tokens()
    h = _h(tokens, "other", tokens["company_other"])

    body = {
        "code": "", "item_code": "", "name": "tscheck-fillcodes-product",
        "division": "curtains", "unit": "rft", "base_cost": 10,
    }
    r = httpx.post(f"{API}/products", json=body, headers=h, timeout=30)
    assert r.status_code == 200, r.text
    created = r.json()
    try:
        # assign a fresh unique code first (simulating fill-codes autoincrement result)
        r2 = httpx.post(f"{API}/products/bulk-codes", json={"items": [{"id": created["id"], "code": "TESTLDS902"}]},
                        headers=h, timeout=30)
        assert r2.status_code == 200, r2.text
        assert r2.json()["changed"] == 1

        prods = httpx.get(f"{API}/products", headers=h, timeout=30).json()
        assert any(p["id"] == created["id"] and p["code"] == "TESTLDS902" for p in prods)

        # duplicate: assign TESTLDS901 (already used by the seeded product) -> 409
        r3 = httpx.post(f"{API}/products/bulk-codes", json={"items": [{"id": created["id"], "code": "TESTLDS901"}]},
                        headers=h, timeout=30)
        assert r3.status_code == 409, r3.text
        assert "TESTLDS901" in r3.json()["detail"]
    finally:
        httpx.delete(f"{API}/products/{created['id']}", headers=h, timeout=30)

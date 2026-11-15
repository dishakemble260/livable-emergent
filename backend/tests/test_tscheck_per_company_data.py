"""Per-company data: a product created in co-other-test with code PRD-0001 succeeds
(codes are per company) and is not visible in the main company (still 21 there).
Cleans up the created test product afterwards.
"""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def _h(tokens, role, company_id):
    return {**auth_headers(tokens, role), "X-Company-Id": company_id}


def test_product_code_isolated_per_company():
    tokens = get_tokens()
    other_h = _h(tokens, "other", tokens["company_other"])
    owner_h = _h(tokens, "owner", tokens["company_main"])

    main_before = httpx.get(f"{API}/products", headers=owner_h, timeout=30).json()
    main_count_before = len(main_before)

    body = {
        "code": "PRD-0001", "item_code": "TS-ITEM", "name": "tscheck-per-company-product",
        "division": "trade", "unit": "pcs", "base_cost": 50,
    }
    r = httpx.post(f"{API}/products", json=body, headers=other_h, timeout=30)
    assert r.status_code == 200, r.text
    created = r.json()
    try:
        assert created["code"] == "PRD-0001"

        main_after = httpx.get(f"{API}/products", headers=owner_h, timeout=30).json()
        assert len(main_after) == main_count_before == 21, (
            f"main company product count changed: before={main_count_before} after={len(main_after)}"
        )
        assert all(p["id"] != created["id"] for p in main_after)
    finally:
        httpx.delete(f"{API}/products/{created['id']}", headers=other_h, timeout=30)

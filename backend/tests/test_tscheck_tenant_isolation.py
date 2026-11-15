"""Strict tenant isolation:
- 'other' token + X-Company-Id=main company -> 404 on products/orders/settings; PATCH product -> 404.
- 'owner' token + X-Company-Id=co-other-test -> 404.
- 'other' only ever sees its own companies in GET /api/companies.
"""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def _h(tokens, role, company_id):
    return {**auth_headers(tokens, role), "X-Company-Id": company_id}


def test_other_cannot_access_main_company():
    tokens = get_tokens()
    main_id = tokens["company_main"]
    h = _h(tokens, "other", main_id)
    assert httpx.get(f"{API}/products", headers=h, timeout=30).status_code == 404
    assert httpx.get(f"{API}/orders", headers=h, timeout=30).status_code == 404
    assert httpx.get(f"{API}/settings", headers=h, timeout=30).status_code == 404


def test_other_patch_main_product_404():
    tokens = get_tokens()
    # discover a real main-company product id using the owner token
    owner_h = _h(tokens, "owner", tokens["company_main"])
    products = httpx.get(f"{API}/products", headers=owner_h, timeout=30).json()
    assert len(products) > 0
    pid = products[0]["id"]

    other_h = _h(tokens, "other", tokens["company_main"])
    r = httpx.patch(f"{API}/products/{pid}", json={"name": "hacked"}, headers=other_h, timeout=30)
    assert r.status_code == 404, r.text


def test_owner_cannot_access_other_company():
    tokens = get_tokens()
    h = _h(tokens, "owner", tokens["company_other"])
    r = httpx.get(f"{API}/products", headers=h, timeout=30)
    assert r.status_code == 404, r.text


def test_other_sees_only_own_companies():
    tokens = get_tokens()
    h = auth_headers(tokens, "other")
    r = httpx.get(f"{API}/companies", headers=h, timeout=30)
    assert r.status_code == 200, r.text
    companies = r.json()
    ids = {c["id"] for c in companies}
    assert tokens["company_main"] not in ids
    assert any(c["name"] for c in companies)

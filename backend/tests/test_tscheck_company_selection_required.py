"""Company selection required: GET /api/products without X-Company-Id returns 400."""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def test_products_without_company_header_400():
    tokens = get_tokens()
    h = auth_headers(tokens, "owner")  # no X-Company-Id set
    r = httpx.get(f"{API}/products", headers=h, timeout=30)
    assert r.status_code == 400, r.text


def test_products_with_company_header_200():
    tokens = get_tokens()
    h = {**auth_headers(tokens, "owner"), "X-Company-Id": tokens["company_main"]}
    r = httpx.get(f"{API}/products", headers=h, timeout=30)
    assert r.status_code == 200, r.text

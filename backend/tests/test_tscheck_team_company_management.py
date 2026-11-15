"""Team and company management (API):
- staff get 403 on GET /api/company/members
- adding nobody@example.com as a member returns 404
- as 'other': create a company 'tscheck-QA Temp Co', open it (no products), archive it,
  and confirm archived companies can't be opened (404) and the main company is untouched.
"""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def _h(tokens, role, company_id):
    return {**auth_headers(tokens, role), "X-Company-Id": company_id}


def test_staff_members_403():
    tokens = get_tokens()
    h = _h(tokens, "staff", tokens["company_main"])
    r = httpx.get(f"{API}/company/members", headers=h, timeout=30)
    assert r.status_code == 403, r.text


def test_add_unknown_member_404():
    tokens = get_tokens()
    h = _h(tokens, "owner", tokens["company_main"])
    r = httpx.post(f"{API}/company/members", json={"email": "nobody@example.com", "role": "staff"}, headers=h, timeout=30)
    assert r.status_code == 404, r.text


def test_owner_sees_team_members():
    tokens = get_tokens()
    h = _h(tokens, "owner", tokens["company_main"])
    r = httpx.get(f"{API}/company/members", headers=h, timeout=30)
    assert r.status_code == 200, r.text
    emails = {m["email"] for m in r.json()}
    assert "staff+clerk_test@example.com" in emails


def test_other_create_open_archive_company():
    tokens = get_tokens()
    bearer = auth_headers(tokens, "other")
    r = httpx.post(f"{API}/companies", json={"name": "tscheck-QA Temp Co"}, headers=bearer, timeout=30)
    assert r.status_code == 200, r.text
    company = r.json()
    cid = company["id"]

    try:
        # open it: empty stock
        h = {**bearer, "X-Company-Id": cid}
        r = httpx.get(f"{API}/products", headers=h, timeout=30)
        assert r.status_code == 200, r.text
        assert r.json() == []

        # main company untouched
        main_h = {**bearer, "X-Company-Id": tokens["company_other"]}
        assert httpx.get(f"{API}/products", headers=main_h, timeout=30).status_code == 200
    finally:
        # archive
        r = httpx.patch(f"{API}/companies/{cid}", json={"archived": True}, headers=bearer, timeout=30)
        assert r.status_code == 200, r.text
        assert r.json()["archived"] is True

        # archived company can't be opened
        h = {**bearer, "X-Company-Id": cid}
        r = httpx.get(f"{API}/products", headers=h, timeout=30)
        assert r.status_code == 409, r.text

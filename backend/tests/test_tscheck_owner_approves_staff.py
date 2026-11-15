"""Owner approves staff on Team card: PATCH /users/{id}/role toggles pending<->staff,
and demoting the only owner is rejected with 409.
"""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def test_toggle_pending_to_staff_and_back():
    tokens = get_tokens()
    h = auth_headers(tokens, "owner")
    pending_id = tokens["pending"]["id"]

    r1 = httpx.patch(f"{API}/users/{pending_id}/role", headers=h, json={"role": "staff"}, timeout=30)
    assert r1.status_code == 200, r1.text
    assert r1.json()["role"] == "staff"

    r2 = httpx.get(f"{API}/users", headers=h, timeout=30)
    row = next(u for u in r2.json()["users"] if u["user_id"] == pending_id)
    assert row["role"] == "staff", row

    r3 = httpx.patch(f"{API}/users/{pending_id}/role", headers=h, json={"role": "pending"}, timeout=30)
    assert r3.status_code == 200, r3.text
    assert r3.json()["role"] == "pending"


def test_demote_only_owner_rejected():
    tokens = get_tokens()
    h = auth_headers(tokens, "owner")
    owner_id = tokens["owner"]["id"]
    r = httpx.patch(f"{API}/users/{owner_id}/role", headers=h, json={"role": "staff"}, timeout=30)
    assert r.status_code == 409, r.text

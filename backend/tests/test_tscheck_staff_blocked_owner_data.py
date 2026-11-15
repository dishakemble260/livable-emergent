"""Staff cannot reach owner API routes: 403 on reports/pnl, reports/gst, users,
expenses, products/export, PUT settings. Owner-page visibility covered by browser check.
"""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"

OWNER_ONLY_GETS = [
    "/reports/pnl?period=month",
    "/reports/gst",
    "/users",
    "/expenses",
    "/products/export",
]


def test_staff_forbidden_on_owner_routes():
    tokens = get_tokens()
    h = auth_headers(tokens, "staff")
    for path in OWNER_ONLY_GETS:
        r = httpx.get(f"{API}{path}", headers=h, timeout=30)
        assert r.status_code == 403, f"{path} -> {r.status_code}: {r.text}"


def test_staff_forbidden_put_settings():
    tokens = get_tokens()
    h = auth_headers(tokens, "staff")
    r = httpx.put(f"{API}/settings", headers=h, json={}, timeout=30)
    assert r.status_code == 403, r.text

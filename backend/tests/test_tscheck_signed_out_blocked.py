"""Signed-out visitors cannot use the app: /api data routes require auth.

Happy-path evidence lives in the browser check (sign-in redirect); here we
confirm the API side with real HTTP calls against the running server.
"""
import httpx

API = "http://localhost:8001/api"
UA = {"User-Agent": "Mozilla/5.0 pytest-authz"}


def test_no_token_products_401():
    r = httpx.get(f"{API}/products", headers=UA, timeout=30)
    assert r.status_code == 401, r.text


def test_no_token_me_401():
    r = httpx.get(f"{API}/me", headers=UA, timeout=30)
    assert r.status_code == 401, r.text


def test_no_token_reports_pnl_401():
    r = httpx.get(f"{API}/reports/pnl?period=month", headers=UA, timeout=30)
    assert r.status_code == 401, r.text

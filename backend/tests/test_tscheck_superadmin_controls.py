"""Super Admin controls: non-super tokens get 403 on /api/superadmin/*; as 'super',
overview/accounts/audit work; suspend/reactivate/remove/complimentary on the 'other'
account round-trips correctly, leaving it active+complimentary at the end.
"""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def test_non_super_tokens_403():
    tokens = get_tokens()
    for role in ("owner", "staff", "pending", "other"):
        h = auth_headers(tokens, role)
        r = httpx.get(f"{API}/superadmin/overview", headers=h, timeout=30)
        assert r.status_code == 403, f"{role}: {r.text}"


def test_super_overview_and_accounts():
    tokens = get_tokens()
    h = auth_headers(tokens, "super")
    r = httpx.get(f"{API}/superadmin/overview?preset=month", headers=h, timeout=30)
    assert r.status_code == 200, r.text
    assert "customers" in r.json()

    r2 = httpx.get(f"{API}/superadmin/accounts?q=Other Test", headers=h, timeout=30)
    assert r2.status_code == 200, r2.text
    rows = r2.json()
    assert any("Other Test" in row["name"] for row in rows), rows


def test_platform_owner_cannot_be_suspended():
    tokens = get_tokens()
    h = auth_headers(tokens, "super")
    rows = httpx.get(f"{API}/superadmin/accounts", headers=h, timeout=30).json()
    owner_acc = next(r for r in rows if r["is_platform_owner"])
    r = httpx.post(f"{API}/superadmin/accounts/{owner_acc['id']}/status",
                   json={"status": "suspended", "reason": "tscheck-should-fail"}, headers=h, timeout=30)
    assert r.status_code == 409, r.text


def test_suspend_reactivate_remove_complimentary_roundtrip():
    tokens = get_tokens()
    super_h = auth_headers(tokens, "super")
    other_h = {**auth_headers(tokens, "other"), "X-Company-Id": tokens["company_other"]}

    rows = httpx.get(f"{API}/superadmin/accounts?q=Other Test", headers=super_h, timeout=30).json()
    other_acc = next(r for r in rows if "Other Test" in r["name"])
    acc_id = other_acc["id"]

    try:
        # sanity: other works before suspension
        assert httpx.get(f"{API}/products", headers=other_h, timeout=30).status_code == 200

        # suspend -> other gets 403
        r = httpx.post(f"{API}/superadmin/accounts/{acc_id}/status",
                       json={"status": "suspended", "reason": "tscheck-suspend"}, headers=super_h, timeout=30)
        assert r.status_code == 200, r.text
        assert httpx.get(f"{API}/products", headers=other_h, timeout=30).status_code == 403

        # reactivate -> other gets 200 again
        r = httpx.post(f"{API}/superadmin/accounts/{acc_id}/status",
                       json={"status": "active", "reason": "tscheck-reactivate"}, headers=super_h, timeout=30)
        assert r.status_code == 200, r.text
        assert httpx.get(f"{API}/products", headers=other_h, timeout=30).status_code == 200

        # remove access (entitlement none) -> 402
        r = httpx.post(f"{API}/superadmin/accounts/{acc_id}/entitlement",
                       json={"kind": "none", "note": "tscheck-remove"}, headers=super_h, timeout=30)
        assert r.status_code == 200, r.text
        assert httpx.get(f"{API}/products", headers=other_h, timeout=30).status_code == 402

        # give complimentary -> restores 200
        r = httpx.post(f"{API}/superadmin/accounts/{acc_id}/entitlement",
                       json={"kind": "complimentary", "note": "tscheck-restore"}, headers=super_h, timeout=30)
        assert r.status_code == 200, r.text
        assert httpx.get(f"{API}/products", headers=other_h, timeout=30).status_code == 200

        # audit log recorded these actions
        audit = httpx.get(f"{API}/superadmin/audit?limit=20", headers=super_h, timeout=30).json()
        actions = [a["action"] for a in audit if a.get("target_id") == acc_id or a.get("account_id") == acc_id]
        assert any("status" in a or "entitlement" in a for a in actions), audit[:5]
    finally:
        # ensure left active + complimentary
        httpx.post(f"{API}/superadmin/accounts/{acc_id}/status", json={"status": "active", "reason": "tscheck-cleanup"},
                   headers=super_h, timeout=30)
        httpx.post(f"{API}/superadmin/accounts/{acc_id}/entitlement", json={"kind": "complimentary", "note": "tscheck-cleanup"},
                   headers=super_h, timeout=30)

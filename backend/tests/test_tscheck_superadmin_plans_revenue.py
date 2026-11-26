"""Super Admin plans & settings + manual plan assignment / extension (no revenue impact, audited).
Changing the Monthly plan price updates /api/public/config; Assign plan / Extend days move the
'other' account's entitlement without creating a payment row (collections unchanged) and both
show up in the audit log; non-super users get 403.
"""
import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def test_non_super_403_on_config():
    tokens = get_tokens()
    for role in ("owner", "staff", "pending", "other"):
        h = auth_headers(tokens, role)
        r = httpx.put(f"{API}/superadmin/config", headers=h, timeout=30, json={"plans": []})
        assert r.status_code == 403, f"{role}: {r.text}"


def test_change_monthly_price_reflects_in_public_config():
    tokens = get_tokens()
    h = auth_headers(tokens, "super")
    cfg = httpx.get(f"{API}/superadmin/config", headers=h, timeout=30).json()
    original_price = next(p["price"] for p in cfg["plans"] if p["id"] == "monthly")
    try:
        cfg["plans"] = [{**p, "price": 1099} if p["id"] == "monthly" else p for p in cfg["plans"]]
        r = httpx.put(f"{API}/superadmin/config", headers=h, timeout=30, json=cfg)
        assert r.status_code == 200, r.text

        pub = httpx.get(f"{API}/public/config", timeout=30).json()
        assert next(p["price"] for p in pub["plans"] if p["id"] == "monthly") == 1099, pub
    finally:
        cfg["plans"] = [{**p, "price": original_price} if p["id"] == "monthly" else p for p in cfg["plans"]]
        r = httpx.put(f"{API}/superadmin/config", headers=h, timeout=30, json=cfg)
        assert r.status_code == 200, r.text
        pub = httpx.get(f"{API}/public/config", timeout=30).json()
        assert next(p["price"] for p in pub["plans"] if p["id"] == "monthly") == original_price


def test_overview_has_revenue_and_renewal_tiles():
    tokens = get_tokens()
    h = auth_headers(tokens, "super")
    r = httpx.get(f"{API}/superadmin/overview?preset=month", headers=h, timeout=30)
    assert r.status_code == 200, r.text
    o = r.json()
    for key in ("active_trials", "collections", "revenue_total", "renewal_rate"):
        assert key in o, o


def test_assign_plan_and_extend_do_not_create_revenue_but_are_audited():
    tokens = get_tokens()
    super_h = auth_headers(tokens, "super")

    rows = httpx.get(f"{API}/superadmin/accounts?q=Other Test", headers=super_h, timeout=30).json()
    acc = next(r for r in rows if "Other Test" in r["name"])
    acc_id = acc["id"]

    before = httpx.get(f"{API}/superadmin/overview?preset=year", headers=super_h, timeout=30).json()
    before_collections = before["collections"]

    try:
        r = httpx.post(f"{API}/superadmin/accounts/{acc_id}/plan", headers=super_h, timeout=30,
                       json={"plan_id": "monthly", "note": "tscheck-manual-assign"})
        assert r.status_code == 200, r.text

        r2 = httpx.post(f"{API}/superadmin/accounts/{acc_id}/extend", headers=super_h, timeout=30,
                        json={"days": 5, "note": "tscheck-manual-extend"})
        assert r2.status_code == 200, r2.text

        after = httpx.get(f"{API}/superadmin/overview?preset=year", headers=super_h, timeout=30).json()
        assert after["collections"] == before_collections, (before_collections, after["collections"])

        audit = httpx.get(f"{API}/superadmin/audit?limit=30", headers=super_h, timeout=30).json()
        acts = [a["action"] for a in audit if a.get("target_id") == acc_id]
        assert any("plan.assign" in a for a in acts), audit[:10]
        assert any("extend" in a for a in acts), audit[:10]
    finally:
        httpx.post(f"{API}/superadmin/accounts/{acc_id}/entitlement", headers=super_h, timeout=30,
                   json={"kind": "complimentary", "note": "tscheck-restore-other"})

"""Role matrix against the real API. Usage: python tests/authz_smoke.py [base_url]"""
import json, sys, urllib.error, urllib.request
t = json.load(open("/tmp/tok.json"))
B = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8001") + "/api"
def req(method, path, who=None, body=None, raw=False):
    h = {"Content-Type": "application/json", "User-Agent": "Mozilla/5.0 authz-smoke"}
    if who: h["Authorization"] = "Bearer " + t[who]["token"]
    r = urllib.request.Request(B + path, data=json.dumps(body).encode() if body is not None else None, method=method, headers=h)
    try:
        with urllib.request.urlopen(r) as resp:
            data = resp.read()
            return resp.status, (None if raw else json.loads(data or b"null"))
    except urllib.error.HTTPError as e:
        return e.code, None
checks = [
 ("GET","/me",None,401),("GET","/me","owner",200),("GET","/me","pending",200),
 ("GET","/products","pending",403),("GET","/products","staff",200),("GET","/products","owner",200),
 ("GET","/summary","staff",200),("GET","/reports/pnl?period=month","staff",403),("GET","/reports/gst","staff",403),
 ("GET","/purchase-orders","staff",403),("GET","/expenses","staff",403),("GET","/users","staff",403),("GET","/users","owner",200),
 ("GET","/orders","staff",200),("GET","/reports/daily","staff",200),("GET","/settings","staff",200),("PUT","/settings","staff",403),
 ("GET","/sales","staff",200),("GET","/services","staff",200),("GET","/products/export","staff",403),("GET","/products/export","owner",200),
 ("GET","/insights","staff",403),("POST","/bills/extract","staff",403),("GET","/production","staff",403),
]
bad = 0
for m, p, w, exp in checks:
    code, _ = req(m, p, w, {} if m in ("PUT", "POST") else None, raw=p.endswith("export"))
    ok = code == exp; bad += not ok
    print("OK  " if ok else "FAIL", m, p, w, code, "expected", exp)
_, rows = req("GET", "/products", "staff"); print("staff: base_cost & profit blanked:", all(r["base_cost"] == 0 and r["profit"] == 0 for r in rows), "| MRP kept:", any(r["mrp"] > 0 for r in rows))
_, rows = req("GET", "/products", "owner"); print("owner sees base_cost:", any(r["base_cost"] > 0 for r in rows))
_, s = req("GET", "/summary", "staff"); print("staff summary profit/investment:", s["profit"], s["investment_value"])
_, me = req("GET", "/me", "owner"); print("owner /me:", me)
_, u = req("GET", "/users", "owner"); print("grantable roles:", u["roles"], "| users:", len(u["users"]))
print("demote the only owner ->", req("PATCH", f"/users/{t['owner']['id']}/role", "owner", {"role": "staff"})[0], "(want 409)")
print("staff grants owner ->", req("PATCH", f"/users/{t['pending']['id']}/role", "staff", {"role": "owner"})[0], "(want 403)")
print("unknown user ->", req("PATCH", "/users/nope/role", "owner", {"role": "staff"})[0], "(want 404)")
print("unknown role ->", req("PATCH", f"/users/{t['pending']['id']}/role", "owner", {"role": "superadmin"})[0], "(want 403)")
print("FAILS", bad)

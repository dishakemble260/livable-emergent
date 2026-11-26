"""Create/reuse Clerk dev test users (owner/staff/pending), set their roles in db.users and print fresh tokens as JSON."""
import asyncio, json, os, urllib.error, urllib.parse, urllib.request
from dotenv import load_dotenv; load_dotenv("/app/backend/.env")
from motor.motor_asyncio import AsyncIOMotorClient
SK = os.environ["CLERK_SECRET_KEY"]
H = {"Authorization": "Bearer " + SK, "Content-Type": "application/json", "User-Agent": "emergent-test"}
USERS = {"owner": "owner+clerk_test@example.com", "staff": "staff+clerk_test@example.com", "pending": "pending+clerk_test@example.com",
         "super": "super+clerk_test@example.com", "other": "other+clerk_test@example.com"}
def call(method, path, body=None):
    req = urllib.request.Request("https://api.clerk.com/v1" + path, data=json.dumps(body).encode() if body is not None else None, method=method, headers=H)
    return json.load(urllib.request.urlopen(req))
def user_for(email):
    found = call("GET", "/users?" + urllib.parse.urlencode({"email_address": email}))
    if found: return found[0]
    return call("POST", "/users", {"email_address": [email], "password": "Test-pass-12345!", "skip_password_checks": True, "first_name": email.split("+")[0].title()})
async def main():
    db = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    out = {}
    for role, email in USERS.items():
        u = user_for(email)
        await db.users.update_one({"user_id": u["id"]}, {"$set": {"user_id": u["id"], "env": "preview", "email": email, "name": role.title() + " Test",
            "platform_role": "superadmin" if role == "super" else "user", "legacy_migrated": True}}, upsert=True)
        if role == "other":  # a second, separate subscriber with its own complimentary account + company (isolation tests)
            acc = await db.accounts.find_one({"owner_user_id": u["id"]})
            if not acc:
                acc = {"id": "acc-other-test", "owner_user_id": u["id"], "owner_email": email, "name": "Other Test Subscriber", "status": "active",
                       "entitlement": {"kind": "complimentary", "note": "test"}, "created_at": "2026-01-01T00:00:00+00:00"}
                await db.accounts.insert_one(dict(acc))
            await db.accounts.update_one({"id": acc["id"]}, {"$set": {"status": "active", "entitlement": {"kind": "complimentary", "note": "test"}}})
            if not await db.companies.find_one({"id": "co-other-test"}):
                await db.companies.insert_one({"id": "co-other-test", "account_id": acc["id"], "name": "Other Test Co", "archived": False, "created_at": "2026-01-01T00:00:00+00:00"})
        if role == "pending":  # fresh sign-up state: no companies, no plan, trial still available
            await db.memberships.delete_many({"user_id": u["id"]})
            await db.trial_registry.delete_many({"email": email})
            acc = await db.accounts.find_one({"owner_user_id": u["id"]})
            if acc:
                await db.companies.delete_many({"account_id": acc["id"]})
                await db.payments.delete_many({"account_id": acc["id"]})
                await db.accounts.delete_one({"id": acc["id"]})
        s = call("POST", "/sessions", {"user_id": u["id"]})
        out[role] = {"id": u["id"], "token": call("POST", f"/sessions/{s['id']}/tokens", {"expires_in_seconds": 3600})["jwt"],
                     "ticket": call("POST", "/sign_in_tokens", {"user_id": u["id"], "expires_in_seconds": 3600})["token"]}
    main_co = await db.companies.find_one({"migrated_default": True})
    out["company_main"], out["company_other"] = main_co["id"], "co-other-test"
    print(json.dumps(out))
asyncio.run(main())

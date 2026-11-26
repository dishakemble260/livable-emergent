"""Entitlement gate (no free loophole) + trial expiry (restricts access but keeps data).

Both tests mutate the shared 'pending' account's entitlement doc directly in Mongo and restore
it afterwards. Kept in ONE module on purpose: pytest.ini pins `-n 2 --dist loadscope` (fixed,
must not be changed), which parallelizes across different *modules* — two separate files both
mutating the same 'pending' entitlement would race on different xdist workers. Same module =
same worker = sequential, so no race.
"""
import os
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from dotenv import load_dotenv
from pymongo import MongoClient

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"
load_dotenv("/app/backend/.env")


@pytest.fixture
def db():
    """Plain sync pymongo (not motor) so this doesn't fight pytest-asyncio's per-test event loop."""
    client = MongoClient(os.environ.get("MONGO_URL", "mongodb://localhost:27017"))
    try:
        yield client[os.environ["DB_NAME"]]
    finally:
        client.close()


def test_no_entitlement_blocks_company_create_and_marks_not_entitled(db):
    """Entitlement gate and no free loophole: force 'pending' to kind=none, confirm 402 + entitled=false."""
    tokens = get_tokens()
    h = auth_headers(tokens, "pending")
    httpx.get(f"{API}/account", headers=h, timeout=30)  # lazily creates/loads the account row
    pending_acc = db.accounts.find_one({"owner_user_id": tokens["pending"]["id"]}, {"_id": 0})
    assert pending_acc, "pending account should exist"
    original_entitlement = pending_acc["entitlement"]

    try:
        db.accounts.update_one({"id": pending_acc["id"]},
                               {"$set": {"entitlement.kind": "none", "entitlement.expires_at": None}})

        r = httpx.get(f"{API}/account", headers=h, timeout=30)
        assert r.status_code == 200, r.text
        assert r.json()["entitled"] is False, r.json()

        r2 = httpx.post(f"{API}/companies", json={"name": "tscheck-pending-co-no-ent"}, headers=h, timeout=30)
        assert r2.status_code == 402, r2.text
    finally:
        db.accounts.update_one({"id": pending_acc["id"]}, {"$set": {"entitlement": original_entitlement}})


def test_trial_expiry_blocks_access_but_keeps_data(db):
    """Trial expiry restricts access but keeps data: force expires_at into the past, confirm
    GET /api/companies -> usable=false, company APIs -> 402, and the company's own data (its name)
    survives untouched; restore the exact original expiry afterwards."""
    tokens = get_tokens()
    h = auth_headers(tokens, "pending")

    httpx.get(f"{API}/account", headers=h, timeout=30)
    pending_acc = db.accounts.find_one({"owner_user_id": tokens["pending"]["id"]}, {"_id": 0})
    assert pending_acc and pending_acc["entitlement"]["kind"] == "trial", pending_acc
    original_expires_at = pending_acc["entitlement"]["expires_at"]

    co_name = "tscheck-trial-expiry-co"
    created = httpx.post(f"{API}/companies", json={"name": co_name}, headers=h, timeout=30)
    assert created.status_code == 200, created.text
    co_id = created.json()["id"]
    assert created.json()["usable"] is True

    try:
        past = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
        db.accounts.update_one({"id": pending_acc["id"]}, {"$set": {"entitlement.expires_at": past}})

        after = httpx.get(f"{API}/companies", headers=h, timeout=30).json()
        co_after = next(c for c in after if c["id"] == co_id)
        assert co_after["usable"] is False, co_after
        assert co_after["name"] == co_name, "company data (name) must be preserved"

        r = httpx.get(f"{API}/products", headers={**h, "X-Company-Id": co_id}, timeout=30)
        assert r.status_code == 402, r.text
    finally:
        db.accounts.update_one({"id": pending_acc["id"]}, {"$set": {"entitlement.expires_at": original_expires_at}})

"""Shared helper to load/refresh Clerk test tokens for owner/staff/pending.

Relies on tests/clerk_tokens.py which also resets db.users roles for the 3
seeded test accounts (owner+clerk_test@example.com, staff+..., pending+...).
"""
import json
import os
import subprocess
import time

TOK_PATH = "/tmp/tok.json"
_TESTS_DIR = os.path.dirname(__file__)


def get_tokens(max_age_seconds: int = 1800) -> dict:
    """Return {role: {id, token, ticket}}; regenerate if missing/stale."""
    needs_refresh = True
    if os.path.exists(TOK_PATH):
        age = time.time() - os.path.getmtime(TOK_PATH)
        if age < max_age_seconds:
            needs_refresh = False
    if needs_refresh:
        subprocess.run(
            ["python", "clerk_tokens.py"],
            cwd=_TESTS_DIR,
            stdout=open(TOK_PATH, "w"),
            check=True,
            timeout=60,
        )
    with open(TOK_PATH) as f:
        return json.load(f)


def auth_headers(tokens: dict, role: str) -> dict:
    return {
        "Authorization": "Bearer " + tokens[role]["token"],
        "User-Agent": "Mozilla/5.0 pytest-authz",
    }

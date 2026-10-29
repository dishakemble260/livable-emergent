"""PIN auth: a single owner PIN, session in an httpOnly JWT cookie."""

import hashlib
import hmac
import os
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import HTTPException, Request

from lib.db import db

SECRET = os.environ.get("JWT_SECRET", "dev-secret-change-me")
COOKIE = "stock_session"
MAX_AGE = 60 * 60 * 24 * 30


def hash_pin(pin: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", pin.encode(), SECRET.encode(), 100_000).hex()


async def current_pin_hash() -> str:
    doc = await db.auth.find_one({"id": "pin"})
    if doc:
        return doc["hash"]
    return hash_pin(os.environ.get("APP_PIN", "1234"))


async def verify_pin(pin: str) -> bool:
    return hmac.compare_digest(hash_pin(pin), await current_pin_hash())


def make_token() -> str:
    exp = datetime.now(timezone.utc) + timedelta(seconds=MAX_AGE)
    return jwt.encode({"sub": "owner", "exp": exp}, SECRET, algorithm="HS256")


async def require_auth(request: Request) -> None:
    token = request.cookies.get(COOKIE)
    if not token:
        raise HTTPException(status_code=401, detail="Not signed in")
    try:
        jwt.decode(token, SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Session expired")

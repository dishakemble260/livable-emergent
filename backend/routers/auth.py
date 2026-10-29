from fastapi import APIRouter, Depends, HTTPException, Response

from lib.auth import COOKIE, MAX_AGE, hash_pin, make_token, require_auth, verify_pin
from lib.db import db
from models.auth import LoginRequest, Me, PinChange

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=Me)
async def login(body: LoginRequest, response: Response):
    if not await verify_pin(body.pin):
        raise HTTPException(status_code=401, detail="Wrong PIN")
    response.set_cookie(COOKIE, make_token(), max_age=MAX_AGE, httponly=True, samesite="lax", path="/")
    return Me(authenticated=True)


@router.post("/logout", response_model=Me)
async def logout(response: Response):
    response.delete_cookie(COOKIE, path="/")
    return Me(authenticated=False)


@router.get("/me", response_model=Me, dependencies=[Depends(require_auth)])
async def me():
    return Me(authenticated=True)


@router.post("/change-pin", response_model=Me, dependencies=[Depends(require_auth)])
async def change_pin(body: PinChange):
    if not await verify_pin(body.current_pin):
        raise HTTPException(status_code=400, detail="Current PIN is incorrect")
    await db.auth.update_one({"id": "pin"}, {"$set": {"id": "pin", "hash": hash_pin(body.new_pin)}}, upsert=True)
    return Me(authenticated=True)

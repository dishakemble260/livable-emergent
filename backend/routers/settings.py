from fastapi import APIRouter, Depends

from lib.auth import require_auth, require_owner
from lib.dates import today_iso
from lib.db import db
from lib.store import get_settings
from models.settings import Settings, Today

router = APIRouter(tags=["settings"], dependencies=[Depends(require_auth)])


@router.get("/settings", response_model=Settings)
async def read_settings():
    return await get_settings()


@router.put("/settings", response_model=Settings, dependencies=[Depends(require_owner)])
async def update_settings(body: Settings):
    await db.settings.update_one({"id": "global"}, {"$set": {"id": "global", **body.model_dump()}}, upsert=True)
    return body


@router.get("/today", response_model=Today)
async def today():
    return Today(date=today_iso())

"""Shared Mongo handle — import `client`/`db` from here (server.py, routers, seed.py)."""

import logging
import os
from pathlib import Path

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, IndexModel

load_dotenv(Path(__file__).parent.parent / ".env")

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

logger = logging.getLogger(__name__)

# One entry per collection: every field a route filters, sorts, or dedupes on. Applied by ensure_indexes() at startup.
INDEXES: dict[str, list[IndexModel]] = {
    "products": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("code", ASCENDING)], name="code", unique=True),
    ],
    "sales": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("product_id", ASCENDING)], name="product_id"),
        IndexModel([("date", DESCENDING), ("created_at", DESCENDING)], name="date_created"),
    ],
    "settings": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "services": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("date", DESCENDING)], name="date")],
    "production": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("date", DESCENDING)], name="date"),
        IndexModel([("materials.product_id", ASCENDING)], name="materials_product"),
    ],
    "expenses": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("date", DESCENDING)], name="date")],
    "insights": [IndexModel([("created_at", DESCENDING)], name="created_at"), IndexModel([("kind", ASCENDING), ("period", ASCENDING)], name="kind_period")],
    "orders": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("bill_no", ASCENDING)], name="bill_no", unique=True)],
    "cron_runs": [IndexModel([("run_id", ASCENDING)], name="run_id", unique=True)],
    "auth": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:  # one at a time so a bad spec skips only itself
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:  # never block boot on an index; the log line names what to fix
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)

"""Shared Mongo handle — import `client`/`db` from here (server.py, routers, seed.py)."""

import logging
import os
from pathlib import Path

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, IndexModel

from lib.tenant import TenantDB

load_dotenv(Path(__file__).parent.parent / ".env")

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
raw_db = client[os.environ["DB_NAME"]]  # unscoped: startup migration, indexes and the cron loop only
db = TenantDB(raw_db)  # shop-data collections are auto-scoped to the selected company (lib/tenant.py)

logger = logging.getLogger(__name__)

# One entry per collection: every field a route filters, sorts, or dedupes on. Applied by ensure_indexes() at startup.
INDEXES: dict[str, list[IndexModel]] = {
    "products": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("company_id", ASCENDING), ("code", ASCENDING)], name="company_code", unique=True),
    ],
    "sales": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("product_id", ASCENDING)], name="product_id"),
        IndexModel([("date", DESCENDING), ("created_at", DESCENDING)], name="date_created"),
    ],
    "settings": [IndexModel([("company_id", ASCENDING), ("id", ASCENDING)], name="company_id_key", unique=True)],
    "services": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("date", DESCENDING)], name="date")],
    "production": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("date", DESCENDING)], name="date"),
        IndexModel([("materials.product_id", ASCENDING)], name="materials_product"),
    ],
    "expenses": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("date", DESCENDING)], name="date")],
    "insights": [IndexModel([("created_at", DESCENDING)], name="created_at"), IndexModel([("kind", ASCENDING), ("period", ASCENDING)], name="kind_period")],
    "orders": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("company_id", ASCENDING), ("bill_no", ASCENDING)], name="company_bill_no", unique=True)],
    "companies": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("account_id", ASCENDING)], name="account_id")],
    "accounts": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("owner_user_id", ASCENDING)], name="owner_user_id")],
    "memberships": [IndexModel([("company_id", ASCENDING), ("user_id", ASCENDING)], name="company_user", unique=True),
                    IndexModel([("user_id", ASCENDING)], name="user_id")],
    "users": [IndexModel([("user_id", ASCENDING)], name="user_id", unique=True), IndexModel([("email", ASCENDING)], name="email")],
    "payments": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("account_id", ASCENDING)], name="account_id"),
                 IndexModel([("razorpay_order_id", ASCENDING)], name="rzp_order")],
    "trial_registry": [IndexModel([("email", ASCENDING)], name="email", unique=True)],
    "webhook_events": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "counters": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "audit_log": [IndexModel([("at", DESCENDING)], name="at"), IndexModel([("account_id", ASCENDING), ("at", DESCENDING)], name="account_at")],
    "cron_runs": [IndexModel([("run_id", ASCENDING)], name="run_id", unique=True)],
    "auth": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:  # one at a time so a bad spec skips only itself
            try:
                await raw_db[collection].create_indexes([model])
            except Exception as exc:  # never block boot on an index; the log line names what to fix
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)

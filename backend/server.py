import asyncio
from contextlib import asynccontextmanager
from fastapi import FastAPI, APIRouter
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
import os
import logging
from pathlib import Path


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
from lib.db import client, ensure_indexes, raw_db
from lib.billing import get_config
from lib.demo import ensure_demo
from lib.migrate import migrate_to_companies
from lib.login_reset import run_one_time_resets
from clerk_auth import clerk_router
from routers import auth, billing, superadmin, bills, daily, gst, monthly, ops, orders, products, purchases, reports, sales, settings, team, sales_docs, purchase_register


# Startup runs before the yield, shutdown after it. Add your own setup/teardown here.
@asynccontextmanager
async def lifespan(app: FastAPI):
    await migrate_to_companies(raw_db)  # idempotent single-shop → companies upgrade
    await get_config()  # loads the grace period
    asyncio.create_task(ensure_demo())  # read-only sample company (seeded once)
    asyncio.create_task(run_one_time_resets())  # owner-requested test-login resets, once per environment
    app.state.index_task = asyncio.create_task(ensure_indexes())  # background: a big index build must not block boot
    yield
    client.close()


# Create the main app without a prefix
app = FastAPI(lifespan=lifespan)

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")


@api_router.get("/")
async def root():
    return {"message": "Bill2Stock API"}


api_router.include_router(auth.router)
api_router.include_router(superadmin.router)
api_router.include_router(billing.router)
api_router.include_router(settings.router)
api_router.include_router(products.router)
api_router.include_router(sales.router)
api_router.include_router(bills.router)
api_router.include_router(ops.router)
api_router.include_router(reports.router)
api_router.include_router(orders.router)
api_router.include_router(monthly.router)
api_router.include_router(gst.router)
api_router.include_router(daily.router)
api_router.include_router(purchases.router)
api_router.include_router(team.router)
api_router.include_router(sales_docs.router)
api_router.include_router(purchase_register.router)

app.include_router(clerk_router)  # /api/clerk/config and /api/__clerk/*
# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

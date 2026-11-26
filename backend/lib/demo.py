"""Read-only demo company every signed-in visitor can explore (seeded once, never writable)."""

import logging

from lib.auth import now_iso
from lib.db import db
from lib.tenant import company_scope

logger = logging.getLogger(__name__)
DEMO_COMPANY_ID = "co-demo"
DEMO_ACCOUNT_ID = "acc-demo"


async def ensure_demo() -> None:
    if not await db.accounts.find_one({"id": DEMO_ACCOUNT_ID}):
        await db.accounts.insert_one({"id": DEMO_ACCOUNT_ID, "owner_user_id": "", "owner_email": "", "name": "Demo", "status": "active",
                                      "is_demo": True, "entitlement": {"kind": "complimentary", "note": "demo"}, "created_at": now_iso()})
    if not await db.companies.find_one({"id": DEMO_COMPANY_ID}):
        await db.companies.insert_one({"id": DEMO_COMPANY_ID, "account_id": DEMO_ACCOUNT_ID, "name": "Demo Furnishings (sample)",
                                       "archived": False, "is_demo": True, "created_at": now_iso()})
    with company_scope(DEMO_COMPANY_ID):
        if await db.products.count_documents({}):
            return
        from models.ops import ExpenseCreate, OrderCreate, OrderGoodsIn, OrderServiceIn
        from models.product import ProductInput
        from models.sale import SaleCreate
        from routers.ops import create_expense
        from routers.orders import create_order
        from routers.products import create_product
        from routers.sales import create_sale

        await db.settings.update_one({"id": "global"}, {"$set": {"id": "global", "shop_name": "Demo Furnishings (sample)",
                                                                 "shop_phone": "98765 43210", "shop_address": "12 MG Road, Bengaluru",
                                                                 "gstin": "29ABCDE1234F1Z5"}}, upsert=True)
        items = [
            ("Linen curtain fabric", "fabric", "mtr", 120, 380, 25), ("Velvet upholstery fabric", "fabric", "mtr", 60, 520, 15),
            ("Floral wallpaper roll", "wallpaper", "sqft", 900, 38, 200), ("Brass curtain hooks", "trade", "pcs", 400, 6, 100),
            ("Blackout lining", "fabric", "mtr", 8, 160, 20), ("Curtain rod 6ft", "trade", "pcs", 30, 450, 10),
        ]
        rows = []
        for name, div, unit, qty, cost, mn in items:
            rows.append(await create_product(ProductInput(name=name, division=div, unit=unit, in_qty=qty, base_cost=cost, min_stock=mn, hsn="5407")))
        await create_sale(SaleCreate(product_id=rows[0].id, qty=12))
        await create_sale(SaleCreate(product_id=rows[2].id, qty=250, discount_pct=5))
        await create_sale(SaleCreate(product_id=rows[3].id, qty=60))
        await create_order(OrderCreate(customer_name="Priya Sharma", customer_phone="9800000001",
                                       goods=[OrderGoodsIn(product_id=rows[1].id, qty=8)],
                                       services=[OrderServiceIn(division="fabric", service_type="Curtain stitching", qty=8, unit="mtr", rate=180, labour_cost=90)],
                                       advance_paid=2000, advance_mode="upi", gst_invoice=True, gst_mode="exclusive"))
        await create_expense(ExpenseCreate(category="Rent", amount=25000))
        await create_expense(ExpenseCreate(category="Electricity", amount=3200))
        logger.info("demo company seeded")

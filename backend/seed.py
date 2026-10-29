"""Idempotent demo seed: default settings + a few products and sales (only when products is empty)."""

import asyncio
from datetime import date, timedelta

from lib.db import db, ensure_indexes
from lib.store import get_row
from models.product import Product
from models.sale import Sale
from models.settings import Settings

PRODUCTS = [
    dict(code="PRD-0001", item_code="KRT-101", name="Cotton Kurta - Blue (M)", in_qty=20, base_cost=350, pricing_mode="default"),
    dict(code="PRD-0002", item_code="LEG-220", name="Stretch Leggings - Black", in_qty=40, base_cost=120, pricing_mode="multiplier", multiplier=2.5),
    dict(code="PRD-0003", item_code="DUP-05", name="Chiffon Dupatta - Printed", in_qty=25, base_cost=180, pricing_mode="gst_margin", gst_pct=5, margin_pct=60),
    dict(code="PRD-0004", item_code="SAR-777", name="Silk Saree - Maroon", in_qty=8, base_cost=1800, pricing_mode="fixed", fixed_mrp=3499),
    dict(code="PRD-0005", item_code="TSH-310", name="Kids T-Shirt (6-7Y)", in_qty=30, base_cost=95, pricing_mode="default"),
]

# (product code, days ago, qty, discount %)
SALES = [("PRD-0001", 3, 4, 0), ("PRD-0002", 2, 10, 10), ("PRD-0003", 2, 5, 0), ("PRD-0004", 1, 2, 5), ("PRD-0005", 0, 6, 15)]


async def main() -> None:
    await ensure_indexes()
    if not await db.settings.find_one({"id": "global"}):
        await db.settings.insert_one({"id": "global", **Settings().model_dump()})
    if await db.products.count_documents({}) > 0:
        print("products exist; skipping product/sale seed")
        return
    ids: dict[str, str] = {}
    for p in PRODUCTS:
        prod = Product(**p)
        await db.products.insert_one(prod.model_dump())
        ids[prod.code] = prod.id
    for code, days_ago, qty, disc in SALES:
        row = await get_row(ids[code])
        assert row
        price = round(row.mrp * (1 - disc / 100), 2)
        revenue, cost = round(price * qty, 2), round(row.base_cost * qty, 2)
        sale = Sale(
            product_id=row.id, product_code=row.code, product_name=row.name,
            date=(date.today() - timedelta(days=days_ago)).isoformat(), qty=qty, mrp=row.mrp,
            selling_price=price, discount_pct=disc, discount_amount=round((row.mrp - price) * qty, 2),
            revenue=revenue, cost=cost, profit=round(revenue - cost, 2),
        )
        await db.sales.insert_one(sale.model_dump())
    print(f"seeded {len(PRODUCTS)} products, {len(SALES)} sales")


DIVISION_PRODUCTS = [
    dict(code="PRD-0101", item_code="FAB-CT58", name="Cotton Fabric 58\" - Off White", division="fabric", unit="mtr", in_qty=120, base_cost=85, pricing_mode="multiplier", multiplier=1.8),
    dict(code="PRD-0102", item_code="FAB-LN44", name="Linen Fabric 44\" - Beige", division="fabric", unit="mtr", in_qty=60, base_cost=240, pricing_mode="default"),
    dict(code="PRD-0103", item_code="HK-100", name="Curtain Hooks (pack of 12)", division="trade", unit="pcs", in_qty=50, base_cost=30, pricing_mode="multiplier", multiplier=2),
    dict(code="PRD-0201", item_code="WP-FLR22", name="Floral Wallpaper - Sage", division="wallpaper", unit="sqft", in_qty=500, base_cost=22, pricing_mode="gst_margin", gst_pct=18, margin_pct=55),
    dict(code="PRD-0202", item_code="WP-TEX09", name="Textured Wallpaper - Grey", division="wallpaper", unit="sqft", in_qty=300, base_cost=35, pricing_mode="default"),
    dict(code="PRD-0301", item_code="RM-FOAM", name="Cushion Foam Sheet", division="manufacturing", kind="raw_material", unit="kg", in_qty=40, base_cost=180, pricing_mode="default"),
    dict(code="PRD-0302", item_code="RM-ZIP", name="Zipper 16\"", division="manufacturing", kind="raw_material", unit="pcs", in_qty=200, base_cost=6, pricing_mode="default"),
    dict(code="PRD-0303", item_code="FG-CUSH", name="Cushion Cover with Filler 16x16", division="manufacturing", kind="finished", unit="pcs", in_qty=0, base_cost=0, pricing_mode="multiplier", multiplier=2.2),
]


async def seed_divisions() -> None:
    """Second idempotent pass: demo data for Fabric / Wallpaper / Manufacturing, services and expenses."""
    from models.ops import ExpenseCreate, MaterialUseIn, ProductionCreate, ServiceCreate
    from models.sale import SaleCreate
    from routers.ops import create_expense, create_production, create_service
    from routers.sales import create_sale

    if await db.products.find_one({"division": {"$in": ["fabric", "wallpaper", "manufacturing"]}}):
        print("division demo data exists; skipping")
        return
    ids: dict[str, str] = {}
    for p in DIVISION_PRODUCTS:
        if await db.products.find_one({"code": p["code"]}):
            continue
        prod = Product(**p)
        await db.products.insert_one(prod.model_dump())
        ids[prod.code] = prod.id
    d = lambda n: (date.today() - timedelta(days=n)).isoformat()  # noqa: E731
    await create_production(ProductionCreate(
        date=d(6), finished_product_id=ids["PRD-0303"], qty_produced=40,
        materials=[MaterialUseIn(product_id=ids["PRD-0301"], qty=12), MaterialUseIn(product_id=ids["PRD-0101"], qty=20),
                   MaterialUseIn(product_id=ids["PRD-0302"], qty=40)],
        labour_cost=1200, overhead_cost=400, note="Batch 1",
    ))
    for code, n, q, disc in [("PRD-0101", 4, 18.5, 5), ("PRD-0102", 3, 6, 0), ("PRD-0201", 2, 120, 10),
                             ("PRD-0202", 1, 80, 0), ("PRD-0303", 1, 15, 8), ("PRD-0103", 0, 6, 0)]:
        await create_sale(SaleCreate(product_id=ids[code], qty=q, date=d(n), discount_pct=disc))
    for div, typ, unit, q, rate, disc, lab, n in [("fabric", "Stitching", "mtr", 18.5, 60, 0, 400, 4),
                                                  ("fabric", "Stitching", "mtr", 6, 75, 10, 150, 3),
                                                  ("wallpaper", "Installation", "sqft", 120, 12, 5, 600, 2)]:
        await create_service(ServiceCreate(division=div, service_type=typ, unit=unit, qty=q, rate=rate,
                                           discount_pct=disc, labour_cost=lab, date=d(n)))
    for cat, div, amt, n in [("Rent", "general", 15000, 5), ("Electricity", "general", 2300, 3),
                             ("Tailor wages", "fabric", 3000, 2), ("Machine maintenance", "manufacturing", 800, 1)]:
        await create_expense(ExpenseCreate(category=cat, division=div, amount=amt, date=d(n)))
    print("seeded division demo data")


if __name__ == "__main__":
    async def _all() -> None:
        await main()
        await seed_divisions()

    asyncio.run(_all())

"""Shared data helpers: settings lookup, stock-row assembly, product-code sequence."""

import os
import re
from typing import Optional

from lib.db import db
from lib.tenant import current_company_id
from lib.pricing import breakdown
from models.product import Product, StockRow
from models.settings import Settings


async def get_settings() -> Settings:
    doc = await db.settings.find_one({"id": "global"}, {"_id": 0})
    if doc is None:  # a company that never saved Settings: its own name, not the app's
        company = await db.companies.find_one({"id": current_company_id()}, {"_id": 0, "name": 1}) or {}
        doc = {"shop_name": company.get("name", "")} if company.get("name") else {}
    # report_email falls back to REPORT_EMAIL until the owner saves Settings
    return Settings(**{"report_email": os.environ.get("REPORT_EMAIL", ""), **doc})


async def sold_aggregates(product_id: Optional[str] = None) -> dict[str, dict]:
    pipeline: list[dict] = []
    if product_id:
        pipeline.append({"$match": {"product_id": product_id}})
    pipeline.append({
        "$group": {
            "_id": "$product_id",
            "sold_qty": {"$sum": "$qty"},
            "sold_value": {"$sum": "$revenue"},
            "cost_of_sold": {"$sum": "$cost"},
            "discount_given": {"$sum": "$discount_amount"},
        }
    })
    agg = {d["_id"]: d async for d in db.sales.aggregate(pipeline)}
    # raw-material consumption from production batches
    upipe: list[dict] = [{"$unwind": "$materials"}]
    if product_id:
        upipe.append({"$match": {"materials.product_id": product_id}})
    upipe.append({"$group": {"_id": "$materials.product_id", "used_qty": {"$sum": "$materials.qty"}}})
    async for d in db.production.aggregate(upipe):
        agg.setdefault(d["_id"], {})["used_qty"] = d["used_qty"]
    return agg


def build_row(doc: dict, s: Settings, agg: dict[str, dict]) -> StockRow:
    p = Product(**doc)
    b = breakdown(p, s)
    a = agg.get(p.id, {})
    sold_qty = a.get("sold_qty", 0)
    used_qty = a.get("used_qty", 0)
    sold_value = a.get("sold_value", 0)
    cost_of_sold = a.get("cost_of_sold", 0)
    closing = p.in_qty - sold_qty - used_qty
    return StockRow(
        **p.model_dump(),
        mrp=b["mrp"],
        formula_label=b["label"],
        gst_rate=b["gst_rate"],
        selling_pre_gst=b["selling_pre_gst"],
        gst_amount=b["gst_amount"],
        owner_margin_value=b["owner_margin_value"],
        architect_value=b["architect_value"],
        loss_discount_pct=b["loss_discount_pct"],
        max_discount_allowed=b["max_discount_allowed"],
        sold_qty=round(sold_qty, 3),
        used_qty=round(used_qty, 3),
        closing_qty=round(closing, 3),
        investment_value=round(p.base_cost * p.in_qty, 2),
        closing_value=round(p.base_cost * closing, 2),
        sold_value=round(sold_value, 2),
        cost_of_sold=round(cost_of_sold, 2),
        profit=round(sold_value - cost_of_sold, 2),
        discount_given=round(a.get("discount_given", 0), 2),
        low_stock=not p.archived and p.min_stock is not None and closing <= p.min_stock + 1e-9,
    )


async def list_rows() -> list[StockRow]:
    s = await get_settings()
    agg = await sold_aggregates()
    docs = await db.products.find({}, {"_id": 0}).sort("code", 1).to_list(10000)
    return [build_row(d, s, agg) for d in docs]


async def get_row(product_id: str) -> Optional[StockRow]:
    doc = await db.products.find_one({"id": product_id}, {"_id": 0})
    if not doc:
        return None
    return build_row(doc, await get_settings(), await sold_aggregates(product_id))


async def max_code_seq(prefix: str) -> int:
    seq = 0
    async for d in db.products.find({"code": {"$regex": f"^{re.escape(prefix)}"}}, {"code": 1}):
        tail = d["code"][len(prefix):]
        if tail.isdigit():
            seq = max(seq, int(tail))
    return seq


def fmt_code(prefix: str, n: int) -> str:
    return f"{prefix}{n:04d}"

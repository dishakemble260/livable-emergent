import io

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse

from lib.auth import current_member, for_member, require_auth, require_perm
from lib.dates import today_iso
from lib.db import db
from lib.store import fmt_code, get_row, get_settings, list_rows, max_code_seq
from models.product import (
    BulkRequest,
    BulkResult,
    NextCodes,
    OkResult,
    Product,
    ProductInput,
    ProductUpdate,
    StockRow,
    Summary,
)
from models.team import BulkAction, BulkActionResult

router = APIRouter(tags=["products"], dependencies=[Depends(require_auth)])


@router.get("/products", response_model=list[StockRow])
async def list_products(member: dict = Depends(current_member)):
    return [for_member(r, member) for r in await list_rows()]


@router.get("/products/next-codes", response_model=NextCodes, dependencies=[Depends(require_perm("stock_edit"))])
async def next_codes(count: int = Query(1, ge=1, le=500)):
    s = await get_settings()
    start = await max_code_seq(s.code_prefix)
    return NextCodes(codes=[fmt_code(s.code_prefix, start + i + 1) for i in range(count)])


@router.post("/products/bulk-action", response_model=BulkActionResult, dependencies=[Depends(require_perm("stock_edit"))])
async def bulk_action_products(body: BulkAction):
    """Archive hides items from the stock list (sales, bills and history stay intact); restore brings them back."""
    changed = 0
    for pid in dict.fromkeys(body.ids):
        res = await db.products.update_one({"id": pid, "archived": {"$ne": body.action == "archive"}},
                                           {"$set": {"archived": body.action == "archive"}})
        changed += res.modified_count
    return BulkActionResult(changed=changed)


@router.get("/products/export", dependencies=[Depends(require_perm("view_costs"))])
async def export_products(ids: str = Query("", max_length=100000)):
    rows = await list_rows()
    wanted = {i for i in ids.split(",") if i}
    rows = [r for r in rows if r.id in wanted] if wanted else [r for r in rows if not r.archived]
    s = await get_settings()
    df = pd.DataFrame([
        {
            "Code": r.code,
            "Item Code": r.item_code,
            "Name": r.name,
            "Division": r.division,
            "Unit": r.unit,
            "Stock In": r.in_qty,
            "Used in Production": r.used_qty,
            "Base Cost": r.base_cost,
            "Formula": r.formula_label,
            "MRP": r.mrp,
            "Sold Qty": r.sold_qty,
            "Closing Stock": r.closing_qty,
            "Investment Value": r.investment_value,
            "Closing Stock Value": r.closing_value,
            "Sold Value": r.sold_value,
            "Profit": r.profit,
            "Discount Given": r.discount_given,
        }
        for r in rows
    ])
    buf = io.BytesIO()
    df.to_excel(buf, index=False, sheet_name=f"Stock ({s.currency})"[:31], engine="openpyxl")
    buf.seek(0)
    filename = f"stock-{today_iso()}.xlsx"
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/products", response_model=StockRow, dependencies=[Depends(require_perm("stock_edit"))])
async def create_product(body: ProductInput):
    s = await get_settings()
    code = body.code or fmt_code(s.code_prefix, await max_code_seq(s.code_prefix) + 1)
    if await db.products.find_one({"code": code}):
        raise HTTPException(status_code=409, detail=f"Code {code} already exists")
    product = Product(**{**body.model_dump(), "code": code})
    await db.products.insert_one(product.model_dump())
    return await get_row(product.id)


@router.post("/products/bulk", response_model=BulkResult, dependencies=[Depends(require_perm("stock_edit"))])
async def bulk_upsert(body: BulkRequest):
    """New codes are inserted; an existing code is a restock (qty added, cost updated)."""
    s = await get_settings()
    seq = await max_code_seq(s.code_prefix)
    created = restocked = 0
    codes: list[str] = []
    for item in body.items:
        code = item.code
        if not code:
            seq += 1
            code = fmt_code(s.code_prefix, seq)
        existing = await db.products.find_one({"code": code})
        if existing:
            update: dict = {"in_qty": existing.get("in_qty", 0) + item.in_qty}
            if item.base_cost > 0:
                update["base_cost"] = item.base_cost
            await db.products.update_one({"code": code}, {"$set": update})
            restocked += 1
        else:
            await db.products.insert_one(Product(**{**item.model_dump(), "code": code}).model_dump())
            created += 1
        codes.append(code)
    return BulkResult(created=created, restocked=restocked, codes=codes)


@router.patch("/products/{product_id}", response_model=StockRow, dependencies=[Depends(require_perm("stock_edit"))])
async def update_product(product_id: str, body: ProductUpdate):
    changes = body.model_dump(exclude_unset=True)
    for key in ("code", "name", "in_qty", "base_cost", "pricing_mode", "division", "unit", "kind"):
        if key in changes and changes[key] is None:
            changes.pop(key)  # these cannot be cleared
    if "code" in changes:
        changes["code"] = changes["code"].strip()
        clash = await db.products.find_one({"code": changes["code"], "id": {"$ne": product_id}})
        if clash:
            raise HTTPException(status_code=409, detail=f"Code {changes['code']} already exists")
    res = await db.products.update_one({"id": product_id}, {"$set": changes}) if changes else None
    if res is not None and res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Product not found")
    if "code" in changes or "name" in changes:
        sync = {k2: changes[k] for k, k2 in (("code", "product_code"), ("name", "product_name")) if k in changes}
        await db.sales.update_many({"product_id": product_id}, {"$set": sync})
    row = await get_row(product_id)
    if not row:
        raise HTTPException(status_code=404, detail="Product not found")
    return row


@router.delete("/products/{product_id}", response_model=OkResult, dependencies=[Depends(require_perm("stock_edit"))])
async def delete_product(product_id: str):
    await _guard_delete(product_id)
    res = await db.products.delete_one({"id": product_id})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Product not found")
    await db.sales.delete_many({"product_id": product_id})
    return OkResult(ok=True)


async def _guard_delete(product_id: str) -> None:
    if await db.production.find_one({"$or": [{"finished_product_id": product_id}, {"materials.product_id": product_id}]}):
        raise HTTPException(status_code=409, detail="This product is used in production batches — delete those batches first")


@router.get("/summary", response_model=Summary)
async def summary(member: dict = Depends(current_member)):
    rows = await list_rows()
    sales_count = await db.sales.count_documents({})
    return for_member(Summary(
        product_count=len(rows),
        total_in_qty=round(sum(r.in_qty for r in rows), 3),
        total_sold_qty=round(sum(r.sold_qty for r in rows), 3),
        closing_qty=round(sum(r.closing_qty for r in rows), 3),
        investment_value=round(sum(r.investment_value for r in rows), 2),
        closing_value=round(sum(r.closing_value for r in rows), 2),
        sold_value=round(sum(r.sold_value for r in rows), 2),
        cost_of_sold=round(sum(r.cost_of_sold for r in rows), 2),
        profit=round(sum(r.profit for r in rows), 2),
        discount_given=round(sum(r.discount_given for r in rows), 2),
        sales_count=sales_count,
    ), member)

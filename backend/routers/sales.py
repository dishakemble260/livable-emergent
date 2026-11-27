from typing import Optional

from fastapi import APIRouter, Depends, HTTPException

from lib.auth import current_member, for_member, require_auth, require_perm
from lib.dates import today_iso
from lib.db import db
from lib.store import get_row
from models.product import OkResult
from models.sale import Sale, SaleCreate

router = APIRouter(tags=["sales"], dependencies=[Depends(require_auth)])


@router.get("/sales", response_model=list[Sale])
async def list_sales(product_id: Optional[str] = None, member: dict = Depends(current_member)):
    query = {"product_id": product_id} if product_id else {}
    docs = await db.sales.find(query, {"_id": 0}).sort([("date", -1), ("created_at", -1)]).to_list(5000)
    return [for_member(Sale(**d), member) for d in docs]


@router.post("/sales", response_model=Sale)
async def create_sale_route(body: SaleCreate, member: dict = Depends(current_member)):
    return for_member(await create_sale(body, member), member)


def check_loss(row, price: float, allow_loss: bool, member: dict | None) -> None:
    """Selling below base cost needs an owner/admin override (recorded in the change history)."""
    if row.base_cost <= 0 or price / (1 + row.gst_rate / 100) >= row.base_cost - 0.005:
        return
    if not allow_loss:
        raise HTTPException(status_code=409, detail=f"LOSS: {row.code} at this discount sells below its base cost "
                                                    f"(max {row.loss_discount_pct:g}% before loss) — an admin must confirm")
    if not member or member.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Only the owner/admin can approve a sale below cost")


async def create_sale(body: SaleCreate, member: dict | None = None) -> Sale:
    """Also used by customer bills."""
    row = await get_row(body.product_id)
    if not row:
        raise HTTPException(status_code=404, detail="Product not found")
    if row.archived:
        raise HTTPException(status_code=400, detail=f"{row.code} is discontinued — restore it before selling")
    if body.qty > row.closing_qty + 1e-9:
        raise HTTPException(status_code=400, detail=f"Only {row.closing_qty:g} left in stock for {row.code}")
    mrp = row.mrp
    if body.selling_price is not None:
        price = body.selling_price
    elif body.discount_pct is not None:
        price = mrp * (1 - body.discount_pct / 100)
    else:
        price = mrp
    price = round(price, 2)
    check_loss(row, price, body.allow_loss, member)
    revenue = round(price * body.qty, 2)
    cost = round(row.base_cost * body.qty, 2)
    sale = Sale(
        product_id=row.id,
        product_code=row.code,
        product_name=row.name,
        date=body.date or today_iso(),
        qty=body.qty,
        mrp=mrp,
        selling_price=price,
        discount_pct=round((mrp - price) / mrp * 100, 2) if mrp else 0,
        discount_amount=round((mrp - price) * body.qty, 2),
        revenue=revenue,
        cost=cost,
        profit=round(revenue - cost, 2),
        note=body.note,
    )
    if body.allow_loss and price / (1 + row.gst_rate / 100) < row.base_cost:
        sale.note = (sale.note + " · below-cost sale approved by " + (member or {}).get("email", "admin")).strip(" ·")
    await db.sales.insert_one(sale.model_dump())
    return sale


@router.delete("/sales/{sale_id}", response_model=OkResult, dependencies=[Depends(require_perm("sales_delete"))])
async def delete_sale(sale_id: str):
    res = await db.sales.delete_one({"id": sale_id})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Sale not found")
    return OkResult(ok=True)

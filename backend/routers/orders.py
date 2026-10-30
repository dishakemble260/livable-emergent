"""Customer bills: goods (any division) + services (stitching / installation) on one bill."""

from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException

from lib.auth import require_auth
from lib.dates import today_iso
from lib.db import db
from lib.store import get_row
from models.ops import Order, OrderCreate, OrderLine, ServiceCreate
from models.product import OkResult
from models.sale import SaleCreate
from routers.ops import create_service
from routers.sales import create_sale

router = APIRouter(tags=["orders"], dependencies=[Depends(require_auth)])


async def _next_bill_no() -> str:
    seq = 0
    async for d in db.orders.find({}, {"bill_no": 1}):
        tail = d["bill_no"].split("-")[-1]
        if tail.isdigit():
            seq = max(seq, int(tail))
    return f"INV-{seq + 1:04d}"


@router.get("/orders", response_model=list[Order])
async def list_orders():
    docs = await db.orders.find({}, {"_id": 0}).sort([("date", -1), ("created_at", -1)]).to_list(2000)
    return [Order(**d) for d in docs]


@router.get("/orders/{order_id}", response_model=Order)
async def get_order(order_id: str):
    doc = await db.orders.find_one({"id": order_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Bill not found")
    return Order(**doc)


@router.post("/orders", response_model=Order)
async def create_order(body: OrderCreate):
    if not body.goods and not body.services:
        raise HTTPException(status_code=400, detail="Add at least one item or service to the bill")
    # validate all stock up-front so a bill is never half-saved
    need: dict[str, float] = defaultdict(float)
    for g in body.goods:
        need[g.product_id] += g.qty
    for pid, q in need.items():
        row = await get_row(pid)
        if not row:
            raise HTTPException(status_code=404, detail="Product not found")
        if q > row.closing_qty + 1e-9:
            raise HTTPException(status_code=400, detail=f"Only {row.closing_qty:g} {row.unit} of {row.code} in stock")

    bill_no = await _next_bill_no()
    date = body.date or today_iso()
    order = Order(bill_no=bill_no, date=date, customer_name=body.customer_name.strip(),
                  customer_phone=body.customer_phone.strip(), lines=[], goods_total=0, service_total=0,
                  discount_total=0, grand_total=0, advance_paid=body.advance_paid, balance=0, note=body.note)
    lines: list[OrderLine] = []
    for g in body.goods:
        s = await create_sale(SaleCreate(product_id=g.product_id, qty=g.qty, date=date,
                                         discount_pct=g.discount_pct, note=f"{bill_no} · {order.customer_name}"))
        await db.sales.update_one({"id": s.id}, {"$set": {"order_id": order.id}})
        row = await get_row(g.product_id)
        lines.append(OrderLine(kind="goods", ref_id=s.id, code=s.product_code, description=s.product_name,
                               qty=s.qty, unit=row.unit if row else "pcs", rate=s.mrp, discount_pct=s.discount_pct,
                               discount_amount=s.discount_amount, amount=s.revenue))
    for sv in body.services:
        j = await create_service(ServiceCreate(**sv.model_dump(), date=date, customer=order.customer_name))
        await db.services.update_one({"id": j.id}, {"$set": {"order_id": order.id}})
        lines.append(OrderLine(kind="service", ref_id=j.id, description=j.service_type + (f" — {j.note}" if j.note else ""),
                               qty=j.qty, unit=j.unit, rate=j.rate, discount_pct=j.discount_pct,
                               discount_amount=j.discount_amount, amount=j.amount))
    order.lines = lines
    order.goods_total = round(sum(ln.amount for ln in lines if ln.kind == "goods"), 2)
    order.service_total = round(sum(ln.amount for ln in lines if ln.kind == "service"), 2)
    order.discount_total = round(sum(ln.discount_amount for ln in lines), 2)
    order.grand_total = round(order.goods_total + order.service_total, 2)
    order.balance = round(order.grand_total - body.advance_paid, 2)
    await db.orders.insert_one(order.model_dump())
    return order


@router.delete("/orders/{order_id}", response_model=OkResult)
async def delete_order(order_id: str):
    """Cancelling a bill removes its sales (stock returns) and its service jobs."""
    if (await db.orders.delete_one({"id": order_id})).deleted_count == 0:
        raise HTTPException(status_code=404, detail="Bill not found")
    await db.sales.delete_many({"order_id": order_id})
    await db.services.delete_many({"order_id": order_id})
    return OkResult(ok=True)

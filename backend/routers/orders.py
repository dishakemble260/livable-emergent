"""Customer bills: goods + services on one bill, optional GST tax invoice, payments, delivery status, ledger."""

import io
import re
from collections import defaultdict

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse

from lib.auth import current_member, require_auth, require_perm
from lib.dates import today_iso
from lib.db import db
from lib.store import get_row, get_settings
from models.ops import (
    CustomerSummary,
    Order,
    OrderCreate,
    OrderLine,
    OrderStatusUpdate,
    Payment,
    PaymentCreate,
    ServiceCreate,
)
from models.product import OkResult
from models.sale import SaleCreate
from models.team import BulkAction, BulkActionResult
from routers.ops import create_service
from routers.sales import check_loss, create_sale
from models.sales_docs import GSTIN_RE

router = APIRouter(tags=["orders"], dependencies=[Depends(require_auth)])
r2 = lambda v: round(v + 0.0, 2)  # noqa: E731


async def _next_bill_no() -> str:
    seq = 0
    async for d in db.orders.find({}, {"bill_no": 1}):
        tail = d["bill_no"].split("-")[-1]
        if tail.isdigit():
            seq = max(seq, int(tail))
    return f"INV-{seq + 1:04d}"


def _apply_tax(line: OrderLine, gst_on: bool, mode: str) -> None:
    if not gst_on or line.gst_pct <= 0:
        line.taxable, line.tax, line.line_total = line.amount, 0, line.amount
        return
    if mode == "inclusive":  # price already contains GST
        line.taxable = r2(line.amount / (1 + line.gst_pct / 100))
        line.tax = r2(line.amount - line.taxable)
        line.line_total = line.amount
    else:  # GST added on top
        line.taxable = line.amount
        line.tax = r2(line.amount * line.gst_pct / 100)
        line.line_total = r2(line.amount + line.tax)


def _totals(o: Order) -> None:
    o.goods_total = r2(sum(ln.amount for ln in o.lines if ln.kind == "goods"))
    o.service_total = r2(sum(ln.amount for ln in o.lines if ln.kind == "service"))
    o.discount_total = r2(sum(ln.discount_amount for ln in o.lines))
    o.taxable_total = r2(sum(ln.taxable for ln in o.lines))
    o.tax_total = r2(sum(ln.tax for ln in o.lines))
    o.igst_amount = o.tax_total if (o.gst_invoice and o.igst) else 0
    half = r2(o.tax_total / 2) if (o.gst_invoice and not o.igst) else 0
    o.cgst, o.sgst = half, r2(o.tax_total - half) if half else 0
    o.grand_total = r2(sum(ln.line_total for ln in o.lines))
    o.paid_total = r2(sum(p.amount for p in o.payments))
    o.advance_paid = o.payments[0].amount if o.payments else 0
    o.balance = r2(o.grand_total - o.paid_total)


@router.get("/orders", response_model=list[Order])
async def list_orders():
    docs = await db.orders.find({}, {"_id": 0}).sort([("date", -1), ("created_at", -1)]).to_list(5000)
    return [Order(**d) for d in docs]


@router.get("/customers", response_model=list[CustomerSummary])
async def customer_ledger():
    groups: dict[str, list[Order]] = defaultdict(list)
    async for d in db.orders.find({}, {"_id": 0}):
        o = Order(**d)
        digits = re.sub(r"\D", "", o.customer_phone)[-10:]
        groups[digits or o.customer_name.strip().lower()].append(o)
    out = []
    for key, orders in groups.items():
        orders.sort(key=lambda x: (x.date, x.created_at), reverse=True)
        out.append(CustomerSummary(
            key=key, name=orders[0].customer_name, phone=next((x.customer_phone for x in orders if x.customer_phone), ""),
            bills=len(orders), total_billed=r2(sum(x.grand_total for x in orders)),
            total_paid=r2(sum(x.paid_total for x in orders)), balance=r2(sum(x.balance for x in orders)),
            last_date=orders[0].date, pending_deliveries=sum(1 for x in orders if x.due_date and x.status != "delivered"),
            order_ids=[x.id for x in orders],
        ))
    out.sort(key=lambda c: (-c.balance, c.name.lower()))
    return out


@router.post("/orders/bulk-action", response_model=BulkActionResult, dependencies=[Depends(require_perm("sales_delete"))])
async def bulk_action_orders(body: BulkAction):
    """Archive tucks bills away from the list; payments, GST and the customer ledger are unchanged."""
    changed = 0
    for oid in dict.fromkeys(body.ids):
        res = await db.orders.update_one({"id": oid, "archived": {"$ne": body.action == "archive"}},
                                         {"$set": {"archived": body.action == "archive"}})
        changed += res.modified_count
    return BulkActionResult(changed=changed)


@router.get("/orders/export")
async def export_orders(ids: str = Query("", max_length=100000)):
    wanted = [i for i in ids.split(",") if i]
    flt = {"id": {"$in": wanted}} if wanted else {"archived": {"$ne": True}}
    docs = await db.orders.find(flt, {"_id": 0}).sort([("date", -1), ("created_at", -1)]).to_list(5000)
    rows = []
    for d in docs:
        o = Order(**d)
        rows.append({"Bill": o.bill_no, "Date": o.date, "Customer": o.customer_name, "Phone": o.customer_phone,
                     "Goods": o.goods_total, "Services": o.service_total, "Discount": o.discount_total, "Taxable": o.taxable_total,
                     "CGST": o.cgst, "SGST": o.sgst, "IGST": o.igst_amount, "Total": o.grand_total, "Paid": o.paid_total,
                     "Balance": o.balance, "GST invoice": "yes" if o.gst_invoice else "no", "Customer GSTIN": o.customer_gstin,
                     "Delivery": o.status if o.due_date else "", "Ready by": o.due_date, "Archived": "yes" if o.archived else ""})
    safe = lambda v: f"'{v}" if isinstance(v, str) and v[:1] in "=+-@" else v  # noqa: E731 — no spreadsheet formulas from user text
    rows = [{k: safe(v) for k, v in r.items()} for r in rows]
    buf = io.BytesIO()
    pd.DataFrame(rows).to_excel(buf, index=False, sheet_name="Bills", engine="openpyxl")
    buf.seek(0)
    return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f'attachment; filename="bills-{today_iso()}.xlsx"'})


@router.get("/orders/{order_id}", response_model=Order)
async def get_order(order_id: str):
    doc = await db.orders.find_one({"id": order_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Bill not found")
    return Order(**doc)


async def price_preview(body: OrderCreate, doc_no: str) -> Order:
    """Priced lines + totals without touching stock (quotations)."""
    s = await get_settings()
    o = Order(bill_no=doc_no, date=body.date or today_iso(), customer_name=body.customer_name.strip(),
              customer_phone=body.customer_phone.strip(), lines=[], goods_total=0, service_total=0, discount_total=0,
              grand_total=0, advance_paid=0, balance=0, note=body.note, due_date=body.due_date, gst_invoice=body.gst_invoice,
              gst_mode=body.gst_mode, igst=body.igst, customer_gstin=body.customer_gstin.strip().upper())
    for g in body.goods:
        row = await get_row(g.product_id)
        if not row:
            raise HTTPException(status_code=404, detail="Product not found")
        price = round(row.mrp * (1 - (g.discount_pct or 0) / 100), 2)
        o.lines.append(OrderLine(kind="goods", ref_id=row.id, code=row.code, description=row.name, qty=g.qty, unit=row.unit,
                                 rate=row.mrp, discount_pct=g.discount_pct or 0, discount_amount=r2((row.mrp - price) * g.qty),
                                 amount=r2(price * g.qty), hsn=row.hsn, gst_pct=row.gst_rate))
    for sv in body.services:
        gross = sv.qty * sv.rate
        disc = gross * (sv.discount_pct or 0) / 100
        o.lines.append(OrderLine(kind="service", ref_id="", description=sv.service_type + (f" — {sv.note}" if sv.note else ""),
                                 qty=sv.qty, unit=sv.unit, rate=sv.rate, discount_pct=sv.discount_pct or 0, discount_amount=r2(disc),
                                 amount=r2(gross - disc), hsn=s.service_sac, gst_pct=s.service_gst_pct))
    for ln in o.lines:
        _apply_tax(ln, body.gst_invoice, body.gst_mode)
    _totals(o)
    return o


async def save_customer_profile(name: str, phone: str, gstin: str, discount_category: str = "") -> None:
    """GST details entered once are reused on the next bill / quotation (matched by phone)."""
    phone = phone.strip()
    if not phone:
        return
    upd: dict = {"name": name.strip()}
    if gstin:
        upd.update(gstin=gstin, registered=True)
    if discount_category:
        upd["discount_category"] = discount_category
    if await db.customers.find_one({"phone": phone}):
        await db.customers.update_one({"phone": phone}, {"$set": upd})
    else:
        from models.sales_docs import CustomerProfile
        await db.customers.insert_one(CustomerProfile(**{"phone": phone, **upd}).model_dump())


@router.post("/orders", response_model=Order)
async def create_order_route(body: OrderCreate, member: dict = Depends(current_member)):
    return await create_order(body, member)


async def create_order(body: OrderCreate, member: dict | None = None) -> Order:
    if not body.goods and not body.services:
        raise HTTPException(status_code=400, detail="Add at least one item or service to the bill")
    gstin = body.customer_gstin.strip().upper()
    if gstin and not GSTIN_RE.match(gstin):
        raise HTTPException(status_code=422, detail="Customer GSTIN looks wrong — 15 characters like 29ABCDE1234F1Z5")
    need: dict[str, float] = defaultdict(float)
    for g in body.goods:
        need[g.product_id] += g.qty
    for pid, q in need.items():  # validate all stock up-front so a bill is never half-saved
        row = await get_row(pid)
        if not row:
            raise HTTPException(status_code=404, detail="Product not found")
        if row.archived:
            raise HTTPException(status_code=400, detail=f"{row.code} is discontinued — restore it before selling")
        if q > row.closing_qty + 1e-9:
            raise HTTPException(status_code=400, detail=f"Only {row.closing_qty:g} {row.unit} of {row.code} in stock")
    for g in body.goods:
        row = await get_row(g.product_id)
        check_loss(row, round(row.mrp * (1 - (g.discount_pct or 0) / 100), 2), body.allow_loss, member)

    s = await get_settings()
    bill_no = await _next_bill_no()
    date = body.date or today_iso()
    order = Order(bill_no=bill_no, date=date, customer_name=body.customer_name.strip(),
                  customer_phone=body.customer_phone.strip(), lines=[], goods_total=0, service_total=0,
                  discount_total=0, grand_total=0, advance_paid=0, balance=0, note=body.note,
                  due_date=body.due_date, gst_invoice=body.gst_invoice, gst_mode=body.gst_mode,
                  igst=body.igst, customer_gstin=body.customer_gstin.strip().upper())
    for g in body.goods:
        sale = await create_sale(SaleCreate(product_id=g.product_id, qty=g.qty, date=date, discount_pct=g.discount_pct,
                                            note=f"{bill_no} · {order.customer_name}", allow_loss=body.allow_loss), member)
        await db.sales.update_one({"id": sale.id}, {"$set": {"order_id": order.id}})
        row = await get_row(g.product_id)
        rate = row.gst_rate if row else s.default_gst_pct
        order.lines.append(OrderLine(kind="goods", ref_id=sale.id, code=sale.product_code, description=sale.product_name,
                                     qty=sale.qty, unit=row.unit if row else "pcs", rate=sale.mrp, discount_pct=sale.discount_pct,
                                     discount_amount=sale.discount_amount, amount=sale.revenue,
                                     hsn=row.hsn if row else "", gst_pct=rate))
    for sv in body.services:
        job = await create_service(ServiceCreate(**sv.model_dump(), date=date, customer=order.customer_name))
        await db.services.update_one({"id": job.id}, {"$set": {"order_id": order.id}})
        order.lines.append(OrderLine(kind="service", ref_id=job.id, description=job.service_type + (f" — {job.note}" if job.note else ""),
                                     qty=job.qty, unit=job.unit, rate=job.rate, discount_pct=job.discount_pct,
                                     discount_amount=job.discount_amount, amount=job.amount,
                                     hsn=s.service_sac, gst_pct=s.service_gst_pct))
    for ln in order.lines:
        _apply_tax(ln, body.gst_invoice, body.gst_mode)
    if body.advance_paid > 0:
        order.payments.append(Payment(date=date, amount=body.advance_paid, note="Advance", mode=body.advance_mode))
    _totals(order)
    await db.orders.insert_one(order.model_dump())
    await save_customer_profile(order.customer_name, order.customer_phone, order.customer_gstin, body.discount_category)
    return order


@router.post("/orders/{order_id}/payments", response_model=Order)
async def add_payment(order_id: str, body: PaymentCreate):
    order = await get_order(order_id)
    if body.amount > order.balance + 0.005:
        raise HTTPException(status_code=400, detail=f"Payment is more than the balance due ({order.balance:g})")
    order.payments.append(Payment(date=body.date or today_iso(), amount=r2(body.amount), note=body.note, mode=body.mode))
    _totals(order)
    await db.orders.update_one({"id": order_id}, {"$set": order.model_dump()})
    return order


@router.patch("/orders/{order_id}/status", response_model=Order)
async def set_status(order_id: str, body: OrderStatusUpdate):
    delivered_on = today_iso() if body.status == "delivered" else ""
    res = await db.orders.update_one({"id": order_id}, {"$set": {"status": body.status, "delivered_on": delivered_on}})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Bill not found")
    return await get_order(order_id)


@router.delete("/orders/{order_id}", response_model=OkResult, dependencies=[Depends(require_perm("sales_delete"))])
async def delete_order(order_id: str):
    """Cancelling a bill removes its sales (stock returns) and its service jobs."""
    if (await db.orders.delete_one({"id": order_id})).deleted_count == 0:
        raise HTTPException(status_code=404, detail="Bill not found")
    await db.sales.delete_many({"order_id": order_id})
    await db.services.delete_many({"order_id": order_id})
    return OkResult(ok=True)

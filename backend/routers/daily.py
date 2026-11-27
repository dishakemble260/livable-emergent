"""Daily closing: money collected by mode, bills made, deliveries done and counter sales for one date."""

import re

from fastapi import APIRouter, Depends, HTTPException, Query

from lib.auth import require_auth
from lib.dates import today_iso
from lib.db import db
from models.closing import DailyBill, DailyClosing, DailyDelivery, DailyPayment, ModeTotal
from models.ops import Order

router = APIRouter(tags=["daily"], dependencies=[Depends(require_auth)])
r2 = lambda v: round(v + 0.0, 2)  # noqa: E731
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
MODES = ["cash", "upi", "card", "bank"]


@router.get("/reports/daily", response_model=DailyClosing)
async def daily_closing(date: str | None = Query(None)):
    d = date or today_iso()
    if not DATE_RE.match(d):
        raise HTTPException(status_code=400, detail="Date must look like 2026-01-31")

    payments: list[DailyPayment] = []
    async for doc in db.orders.find({"payments.date": d}, {"_id": 0}).sort("bill_no", 1):
        o = Order(**doc)
        payments += [DailyPayment(order_id=o.id, bill_no=o.bill_no, customer=o.customer_name, mode=p.mode,
                                  amount=p.amount, note=p.note) for p in o.payments if p.date == d]
    collections = [ModeTotal(mode=m, amount=r2(sum(p.amount for p in payments if p.mode == m)),
                             count=sum(1 for p in payments if p.mode == m)) for m in MODES]

    bill_docs = await db.orders.find({"date": d}, {"_id": 0}).sort("bill_no", 1).to_list(5000)
    bills = [DailyBill(order_id=o.id, bill_no=o.bill_no, customer=o.customer_name, grand_total=o.grand_total,
                       balance=o.balance, gst_invoice=o.gst_invoice) for o in (Order(**x) for x in bill_docs)]

    del_docs = await db.orders.find({"delivered_on": d}, {"_id": 0}).sort("bill_no", 1).to_list(5000)
    deliveries = [DailyDelivery(order_id=o.id, bill_no=o.bill_no, customer=o.customer_name, due_date=o.due_date)
                  for o in (Order(**x) for x in del_docs)]
    due_pending = await db.orders.count_documents({"due_date": {"$ne": "", "$lte": d}, "status": {"$ne": "delivered"}})

    counter = await db.sales.find({"date": d, "order_id": {"$in": [None, ""]}}, {"_id": 0, "revenue": 1}).to_list(10000)
    expenses = await db.expenses.find({"date": d, "kind": {"$nin": ["withdrawal", "investment", "restock"]}}, {"_id": 0, "amount": 1}).to_list(10000)

    return DailyClosing(
        date=d, collections=collections, collected_total=r2(sum(p.amount for p in payments)), payments=payments,
        bills=bills, billed_total=r2(sum(b.grand_total for b in bills)), deliveries=deliveries, due_pending=due_pending,
        counter_sales_count=len(counter), counter_sales_total=r2(sum(x.get("revenue", 0) for x in counter)),
        expenses_total=r2(sum(x.get("amount", 0) for x in expenses)),
    )

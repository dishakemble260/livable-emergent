"""Purchase orders to suppliers. Receiving an order adds its quantities to stock."""

from fastapi import APIRouter, Depends, HTTPException

from lib.auth import require_perm
from lib.dates import today_iso
from lib.db import db
from lib.store import get_row
from models.product import OkResult
from models.purchase_bill import PurchaseBillHeader, PurchaseBillLine
from routers.purchase_register import bill_exists, record_bill
from models.purchase import PurchaseLine, PurchaseOrder, PurchaseOrderCreate, SupplierInfo, ReceiveIn, SupplierBill

router = APIRouter(tags=["purchases"], dependencies=[Depends(require_perm("purchases"))])
r2 = lambda v: round(v + 0.0, 2)  # noqa: E731


async def _next_po_no() -> str:
    seq = 0
    async for d in db.purchase_orders.find({}, {"po_no": 1}):
        tail = d["po_no"].split("-")[-1]
        if tail.isdigit():
            seq = max(seq, int(tail))
    return f"PO-{seq + 1:04d}"


async def _get(po_id: str) -> PurchaseOrder:
    doc = await db.purchase_orders.find_one({"id": po_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Purchase order not found")
    return PurchaseOrder(**doc)


@router.get("/purchase-orders", response_model=list[PurchaseOrder])
async def list_pos():
    docs = await db.purchase_orders.find({}, {"_id": 0}).sort([("date", -1), ("created_at", -1)]).to_list(2000)
    return [PurchaseOrder(**d) for d in docs]


@router.get("/suppliers", response_model=list[SupplierInfo])
async def suppliers():
    """Every supplier named on a product or a purchase order, with the last phone used."""
    found: dict[str, SupplierInfo] = {}
    for name in await db.products.distinct("supplier"):
        if name and name.strip():
            found.setdefault(name.strip().lower(), SupplierInfo(name=name.strip(), phone=""))
    async for d in db.purchase_orders.find({}, {"_id": 0, "supplier": 1, "supplier_phone": 1}).sort("created_at", 1):
        key = d["supplier"].strip().lower()
        prev = found.get(key)
        found[key] = SupplierInfo(name=d["supplier"].strip(), phone=d.get("supplier_phone") or (prev.phone if prev else ""))
    return sorted(found.values(), key=lambda s: s.name.lower())


@router.get("/purchase-orders/{po_id}", response_model=PurchaseOrder)
async def get_po(po_id: str):
    return await _get(po_id)


@router.post("/purchase-orders", response_model=PurchaseOrder)
async def create_po(body: PurchaseOrderCreate):
    lines: list[PurchaseLine] = []
    for ln in body.lines:
        p = await db.products.find_one({"id": ln.product_id}, {"_id": 0})
        if not p:
            raise HTTPException(status_code=404, detail="Product not found")
        rate = ln.rate if ln.rate is not None else float(p.get("base_cost", 0))
        lines.append(PurchaseLine(product_id=p["id"], code=p["code"], name=p["name"], unit=p.get("unit", "pcs"),
                                  qty=round(ln.qty, 3), rate=r2(rate), amount=r2(rate * ln.qty)))
    supplier = body.supplier.strip()
    po = PurchaseOrder(po_no=await _next_po_no(), date=today_iso(), supplier=supplier, supplier_phone=body.supplier_phone.strip(),
                       note=body.note.strip(), lines=lines, total=r2(sum(x.amount for x in lines)))
    await db.purchase_orders.insert_one(po.model_dump())
    # remember the supplier on products that don't have one yet
    await db.products.update_many({"id": {"$in": [x.product_id for x in lines]}, "supplier": {"$in": [None, ""]}},
                                  {"$set": {"supplier": supplier}})
    return po


@router.post("/purchase-orders/{po_id}/receive", response_model=PurchaseOrder)
async def receive_po(po_id: str, body: ReceiveIn | None = None):
    """Goods arrived (all or part): add the received qty to stock, set base cost to the ordered rate, match the supplier bill.
    Creating a PO never touches stock — only receiving does."""
    body = body or ReceiveIn()
    po = await _get(po_id)
    if po.status in ("received", "cancelled"):
        raise HTTPException(status_code=409, detail=f"{po.po_no} is already {po.status}")
    bill_no = body.supplier_bill_no.strip()
    if bill_no:
        dup = await db.purchase_orders.find_one({"supplier": po.supplier, "supplier_bills.bill_no": bill_no}, {"po_no": 1})
        ref = dup["po_no"] if dup else await bill_exists(po.supplier, bill_no)
        if ref:
            raise HTTPException(status_code=409, detail=f"Supplier bill {bill_no} is already entered on {ref}")
    want = {ln.product_id: ln.qty for ln in body.lines}
    plan = []
    for ln in po.lines:
        left = round(ln.qty - ln.received_qty, 4)
        q = left if not body.lines else want.get(ln.product_id, 0)
        if q > left + 1e-9:
            raise HTTPException(status_code=400, detail=f"{ln.code}: only {left:g} {ln.unit} still pending")
        plan.append((ln, q))
    if not any(q > 0 for _, q in plan):
        raise HTTPException(status_code=400, detail="Enter the quantity received for at least one item")
    # claim the PO so two clicks can't add the same goods twice
    claimed = await db.purchase_orders.find_one_and_update({"id": po_id, "status": po.status, "lines": [l.model_dump() for l in po.lines]},
                                                           {"$set": {"status": "receiving"}})
    if not claimed:
        raise HTTPException(status_code=409, detail="This order changed meanwhile — refresh and try again")
    for ln, q in plan:
        if q <= 0:
            continue
        update: dict = {"$inc": {"in_qty": q}}
        if ln.rate > 0:
            update["$set"] = {"base_cost": ln.rate}
        await db.products.update_one({"id": ln.product_id}, update)
        ln.received_qty = round(ln.received_qty + q, 4)
    done = all(ln.received_qty >= ln.qty - 1e-9 for ln in po.lines)
    po.status, po.received_on = ("received" if done else "partial"), today_iso()
    received_lines = []
    for ln, q in plan:
        if q > 0:
            row = await get_row(ln.product_id)
            received_lines.append(PurchaseBillLine(code=ln.code, name=ln.name, hsn=row.hsn if row else "", qty=q, unit=ln.unit, rate=ln.rate,
                                                   gst_pct=row.gst_rate if row else 0))
    await record_bill(PurchaseBillHeader(supplier=po.supplier, supplier_gstin=body.supplier_gstin, bill_no=bill_no,
                                         bill_date=body.supplier_bill_date or today_iso(), igst=body.igst), received_lines, "po", po.po_no)
    if bill_no:
        po.supplier_bills.append(SupplierBill(bill_no=bill_no, date=body.supplier_bill_date, amount=body.bill_amount, received_on=po.received_on))
    await db.purchase_orders.update_one({"id": po_id}, {"$set": {"status": po.status, "received_on": po.received_on,
                                                                 "lines": [l.model_dump() for l in po.lines],
                                                                 "supplier_bills": [b.model_dump() for b in po.supplier_bills]}})
    return po


@router.post("/purchase-orders/{po_id}/cancel", response_model=PurchaseOrder)
async def cancel_po(po_id: str):
    """Supplier won't deliver the rest. Goods already received stay in stock."""
    po = await _get(po_id)
    if po.status not in ("sent", "partial"):
        raise HTTPException(status_code=409, detail=f"{po.po_no} is {po.status}")
    await db.purchase_orders.update_one({"id": po_id, "status": po.status}, {"$set": {"status": "cancelled"}})
    po.status = "cancelled"
    return po


@router.delete("/purchase-orders/{po_id}", response_model=OkResult)
async def delete_po(po_id: str):
    po = await _get(po_id)
    if po.status != "sent" or any(ln.received_qty for ln in po.lines):
        raise HTTPException(status_code=409, detail="Goods were received on this order — cancel it instead of deleting")
    await db.purchase_orders.delete_one({"id": po_id})
    return OkResult(ok=True)


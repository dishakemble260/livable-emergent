"""Purchase orders to suppliers. Receiving an order adds its quantities to stock."""

from fastapi import APIRouter, Depends, HTTPException

from lib.auth import require_perm
from lib.dates import today_iso
from lib.db import db
from models.product import OkResult
from models.purchase import PurchaseLine, PurchaseOrder, PurchaseOrderCreate, SupplierInfo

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
async def receive_po(po_id: str):
    """Goods arrived: add each line's qty to stock and update the product's base cost to the ordered rate."""
    po = await _get(po_id)
    if po.status == "received":
        raise HTTPException(status_code=409, detail=f"{po.po_no} is already received")
    for ln in po.lines:
        update: dict = {"$inc": {"in_qty": ln.qty}}
        if ln.rate > 0:
            update["$set"] = {"base_cost": ln.rate}
        await db.products.update_one({"id": ln.product_id}, update)
    po.status, po.received_on = "received", today_iso()
    await db.purchase_orders.update_one({"id": po_id}, {"$set": {"status": po.status, "received_on": po.received_on}})
    return po


@router.delete("/purchase-orders/{po_id}", response_model=OkResult)
async def delete_po(po_id: str):
    po = await _get(po_id)
    if po.status == "received":
        raise HTTPException(status_code=409, detail="A received order already added stock — it can't be deleted")
    await db.purchase_orders.delete_one({"id": po_id})
    return OkResult(ok=True)


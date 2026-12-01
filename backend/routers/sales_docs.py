"""Quotations (convert → invoice), customer profiles with GST details, assets & catalogs, barcode lookup, code generator."""

from fastapi import APIRouter, Depends, HTTPException, Query

from lib.auth import audit, current_member, for_member, require_auth, require_perm
from lib.codes import next_codes, taken_codes
from lib.dates import today_iso
from lib.db import db
from lib.store import get_settings
from models.ops import Order
from models.product import OkResult
from models.sales_docs import (Asset, AssetBulk, AssetBulkResult, AssetIn, AssetUpdate, CustomerProfile, CustomerProfileIn, LookupResult, Quotation, QuotationCreate,
                               QuoteConvert)
from models.team import BulkAction, BulkActionResult
from routers.orders import create_order, price_preview, save_customer_profile

router = APIRouter(tags=["sales-docs"], dependencies=[Depends(require_auth)])


async def _next_quote_no() -> str:
    seq = 0
    async for d in db.quotations.find({}, {"quote_no": 1}):
        tail = d["quote_no"].split("-")[-1]
        if tail.isdigit():
            seq = max(seq, int(tail))
    return f"QT-{seq + 1:04d}"


# ---- quotations ---------------------------------------------------------------------------------
@router.get("/quotations", response_model=list[Quotation])
async def list_quotations():
    docs = await db.quotations.find({}, {"_id": 0}).sort("created_at", -1).to_list(2000)
    return [Quotation(**d) for d in docs]


@router.get("/quotations/{qid}", response_model=Quotation)
async def get_quotation(qid: str):
    doc = await db.quotations.find_one({"id": qid}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Quotation not found")
    return Quotation(**doc)


@router.post("/quotations", response_model=Quotation)
async def create_quotation(body: QuotationCreate):
    if not body.goods and not body.services:
        raise HTTPException(status_code=400, detail="Add at least one item or service")
    no = await _next_quote_no()
    req = body.model_dump(exclude={"valid_till"})
    req.update(advance_paid=0, allow_loss=False)
    preview = await price_preview(body, no)
    q = Quotation(quote_no=no, date=preview.date, valid_till=body.valid_till, request=req, preview=preview)
    await db.quotations.insert_one(q.model_dump())
    await save_customer_profile(body.customer_name, body.customer_phone, preview.customer_gstin, body.discount_category)
    return q


@router.post("/quotations/{qid}/convert", response_model=Order)
async def convert_quotation(qid: str, body: QuoteConvert, member: dict = Depends(current_member)):
    q = await get_quotation(qid)
    if q.status != "open":
        raise HTTPException(status_code=409, detail=f"This quotation is already {q.status}")
    claimed = await db.quotations.find_one_and_update({"id": qid, "status": "open"}, {"$set": {"status": "converting"}})
    if not claimed:
        raise HTTPException(status_code=409, detail="This quotation is being converted already")
    req = q.request.model_copy(update={"date": None, "advance_paid": body.advance_paid, "advance_mode": body.advance_mode,
                                       "allow_loss": body.allow_loss, "note": (q.request.note + f" · from {q.quote_no}").strip(" ·")})
    try:
        order = await create_order(req, member)
    except Exception:
        await db.quotations.update_one({"id": qid}, {"$set": {"status": "open"}})
        raise
    await db.quotations.update_one({"id": qid}, {"$set": {"status": "converted", "order_id": order.id, "order_bill_no": order.bill_no,
                                                          "converted_at": today_iso()}})
    return order


@router.post("/quotations/{qid}/cancel", response_model=Quotation)
async def cancel_quotation(qid: str):
    res = await db.quotations.update_one({"id": qid, "status": "open"}, {"$set": {"status": "cancelled"}})
    if not res.matched_count:
        raise HTTPException(status_code=409, detail="Only open quotations can be cancelled")
    return await get_quotation(qid)


# ---- customer profiles -------------------------------------------------------------------------
@router.get("/customer-profiles", response_model=list[CustomerProfile])
async def list_profiles():
    docs = await db.customers.find({}, {"_id": 0}).sort("name", 1).to_list(5000)
    return [CustomerProfile(**d) for d in docs]


@router.put("/customer-profiles", response_model=CustomerProfile)
async def upsert_profile(body: CustomerProfileIn):
    if body.registered and not body.gstin:
        raise HTTPException(status_code=422, detail="A GST-registered customer needs a GSTIN")
    data = body.model_dump()
    if not body.registered:
        data["gstin"] = ""
    flt = {"phone": body.phone.strip()} if body.phone.strip() else {"name": body.name.strip(), "phone": ""}
    existing = await db.customers.find_one(flt, {"_id": 0})
    if existing:
        await db.customers.update_one({"id": existing["id"]}, {"$set": data})
        return CustomerProfile(**{**existing, **data})
    p = CustomerProfile(**data)
    await db.customers.insert_one(p.model_dump())
    return p


# ---- assets & catalogs -------------------------------------------------------------------------
@router.get("/assets", response_model=list[Asset])
async def list_assets(member: dict = Depends(current_member)):
    docs = await db.assets.find({}, {"_id": 0}).sort("code", 1).to_list(5000)
    return [a if "view_costs" in member["perms"] else a.model_copy(update={"value": 0}) for a in (Asset(**d) for d in docs)]


@router.post("/assets", response_model=Asset, dependencies=[Depends(require_perm("stock_edit"))])
async def create_asset(body: AssetIn):
    s = await get_settings()
    taken = await taken_codes()
    if body.code.strip() and body.code.strip() in taken:
        raise HTTPException(status_code=409, detail=f"Code {body.code.strip()} is already used")
    code = body.code.strip() or (await next_codes(s, 1, taken, prefix=s.code_prefix + ("C" if body.kind == "catalog" else "A")))[0]
    a = Asset(**{**body.model_dump(), "code": code})
    await db.assets.insert_one(a.model_dump())
    return a


@router.post("/assets/bulk", response_model=AssetBulkResult, dependencies=[Depends(require_perm("stock_edit"))])
async def import_assets(body: AssetBulk):
    """Excel import of assets & catalogs — all-or-nothing; codes must be unique (blank = auto)."""
    s = await get_settings()
    taken = await taken_codes()
    given = [i.code.strip() for i in body.items if i.code.strip()]
    dup = sorted({c for c in given if c in taken or given.count(c) > 1})
    if dup:
        raise HTTPException(status_code=409, detail=f"Codes already used or repeated: {', '.join(dup[:8])}")
    taken |= set(given)
    docs, codes = [], []
    for i in body.items:
        code = i.code.strip() or (await next_codes(s, 1, taken, prefix=s.code_prefix + ("C" if i.kind == "catalog" else "A")))[0]
        docs.append(Asset(**{**i.model_dump(), "code": code}).model_dump())
        codes.append(code)
    await db.assets.insert_many(docs)
    return AssetBulkResult(created=len(docs), codes=codes)


@router.patch("/assets/{aid}", response_model=Asset, dependencies=[Depends(require_perm("stock_edit"))])
async def update_asset(aid: str, body: AssetUpdate):
    upd = body.model_dump(exclude_none=True)
    if "code" in upd:
        clash = await db.products.find_one({"code": upd["code"]}) or await db.assets.find_one({"code": upd["code"], "id": {"$ne": aid}})
        if clash:
            raise HTTPException(status_code=409, detail=f"Code {upd['code']} is already used")
    res = await db.assets.update_one({"id": aid}, {"$set": upd})
    if not res.matched_count:
        raise HTTPException(status_code=404, detail="Asset not found")
    return Asset(**await db.assets.find_one({"id": aid}, {"_id": 0}))


@router.post("/assets/bulk-action", response_model=BulkActionResult, dependencies=[Depends(require_perm("stock_edit"))])
async def bulk_assets(body: BulkAction):
    upd = {"location": body.value} if body.action == "set_location" else {"status": "discontinued" if body.action == "archive" else "active"}
    changed = 0
    for aid in dict.fromkeys(body.ids):
        changed += (await db.assets.update_one({"id": aid}, {"$set": upd})).modified_count
    return BulkActionResult(changed=changed)


# ---- barcode lookup & code generator -----------------------------------------------------------
@router.get("/lookup", response_model=LookupResult)
async def lookup(code: str = Query(min_length=1, max_length=60)):
    c = code.strip()
    p = await db.products.find_one({"$or": [{"code": c}, {"item_code": c}]}, {"_id": 0})
    if p:
        return LookupResult(type="product", id=p["id"], code=p["code"], name=p["name"], status="discontinued" if p.get("archived") else "active")
    a = await db.assets.find_one({"code": c}, {"_id": 0})
    if a:
        return LookupResult(type=a["kind"], id=a["id"], code=a["code"], name=a["name"], status=a.get("status", "active"))
    raise HTTPException(status_code=404, detail=f"No item, asset or catalog with code {c}")


@router.get("/codes/preview", response_model=list[str])
async def code_preview(count: int = Query(3, ge=1, le=500), division: str = Query("", max_length=20), category: str = Query("", max_length=60),
                       mrp: float = Query(0, ge=0), discountable: bool = True, kind: str = Query("product", max_length=10)):
    s = await get_settings()
    prefix = s.code_prefix + ({"asset": "A", "catalog": "C"}.get(kind, ""))
    return await next_codes(s, count, prefix=prefix, division=division, category=category, mrp=mrp, discountable=discountable)


__all__ = ["router", "audit", "for_member", "OkResult"]

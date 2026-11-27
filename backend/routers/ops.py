"""Service jobs, manufacturing production batches and expenses."""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException

from lib.auth import current_member, for_member, require_auth, require_perm
from lib.dates import today_iso
from lib.db import db
from lib.store import get_row
from models.ops import (
    Expense,
    ExpenseCreate,
    MaterialUse,
    ProductionBatch,
    ProductionCreate,
    ServiceCreate,
    ServiceJob,
)
from models.product import OkResult

router = APIRouter(tags=["operations"], dependencies=[Depends(require_auth)])


# ---------- services (stitching / installation) ----------
@router.get("/services", response_model=list[ServiceJob])
async def list_services(division: Optional[str] = None, member: dict = Depends(current_member)):
    q = {"division": division} if division else {}
    docs = await db.services.find(q, {"_id": 0}).sort([("date", -1), ("created_at", -1)]).to_list(5000)
    return [for_member(ServiceJob(**d), member) for d in docs]


@router.post("/services", response_model=ServiceJob)
async def create_service_route(body: ServiceCreate, member: dict = Depends(current_member)):
    return for_member(await create_service(body), member)


async def create_service(body: ServiceCreate) -> ServiceJob:
    """Also used by customer bills."""
    gross = round(body.qty * body.rate, 2)
    disc = round(gross * body.discount_pct / 100, 2)
    amount = round(gross - disc, 2)
    job = ServiceJob(
        **{**body.model_dump(), "date": body.date or today_iso()},
        gross=gross,
        discount_amount=disc,
        amount=amount,
        profit=round(amount - body.labour_cost, 2),
    )
    await db.services.insert_one(job.model_dump())
    return job


@router.delete("/services/{job_id}", response_model=OkResult, dependencies=[Depends(require_perm("sales_delete"))])
async def delete_service(job_id: str):
    if (await db.services.delete_one({"id": job_id})).deleted_count == 0:
        raise HTTPException(status_code=404, detail="Service entry not found")
    return OkResult(ok=True)


# ---------- manufacturing ----------
@router.get("/production", response_model=list[ProductionBatch], dependencies=[Depends(require_perm("manufacturing"))])
async def list_production():
    docs = await db.production.find({}, {"_id": 0}).sort([("date", -1), ("created_at", -1)]).to_list(5000)
    return [ProductionBatch(**d) for d in docs]


@router.post("/production", response_model=ProductionBatch, dependencies=[Depends(require_perm("manufacturing"))])
async def create_production(body: ProductionCreate):
    finished = await get_row(body.finished_product_id)
    if not finished:
        raise HTTPException(status_code=404, detail="Finished product not found")
    ids = [m.product_id for m in body.materials]
    if len(set(ids)) != len(ids):
        raise HTTPException(status_code=400, detail="Each raw material can appear only once per batch")
    if body.finished_product_id in ids:
        raise HTTPException(status_code=400, detail="The finished product cannot also be a raw material")
    uses: list[MaterialUse] = []
    for m in body.materials:
        row = await get_row(m.product_id)
        if not row:
            raise HTTPException(status_code=404, detail="Raw material not found")
        if m.qty > row.closing_qty + 1e-9:
            raise HTTPException(status_code=400, detail=f"Only {row.closing_qty:g} {row.unit} of {row.code} in stock")
        uses.append(MaterialUse(
            product_id=row.id, code=row.code, name=row.name, unit=row.unit,
            qty=m.qty, unit_cost=row.base_cost, cost=round(row.base_cost * m.qty, 2),
        ))
    material_cost = round(sum(u.cost for u in uses), 2)
    services_cost = round(sum(sv.amount for sv in body.services), 2)
    total = round(material_cost + body.labour_cost + body.overhead_cost + services_cost, 2)
    unit_cost = round(total / body.qty_produced, 4)
    batch = ProductionBatch(
        date=body.date or today_iso(),
        finished_product_id=finished.id, finished_code=finished.code,
        finished_name=finished.name, finished_unit=finished.unit,
        qty_produced=body.qty_produced, materials=uses, material_cost=material_cost,
        labour_cost=body.labour_cost, overhead_cost=body.overhead_cost, services=body.services, services_cost=services_cost,
        total_cost=total, unit_cost=round(unit_cost, 2), note=body.note,
    )
    # finished goods: add produced qty, base cost = moving average over stock on hand
    on_hand = max(finished.closing_qty, 0)
    new_cost = (finished.base_cost * on_hand + total) / (on_hand + body.qty_produced)
    await db.products.update_one(
        {"id": finished.id},
        {"$set": {"in_qty": finished.in_qty + body.qty_produced, "base_cost": round(new_cost, 2)}},
    )
    await db.production.insert_one(batch.model_dump())
    return batch


@router.delete("/production/{batch_id}", response_model=OkResult, dependencies=[Depends(require_perm("manufacturing"))])
async def delete_production(batch_id: str):
    doc = await db.production.find_one({"id": batch_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Batch not found")
    finished = await get_row(doc["finished_product_id"])
    if finished:
        if finished.closing_qty + 1e-9 < doc["qty_produced"]:
            raise HTTPException(status_code=400, detail="Part of this batch is already sold — cannot undo it")
        await db.products.update_one({"id": finished.id}, {"$set": {"in_qty": finished.in_qty - doc["qty_produced"]}})
    await db.production.delete_one({"id": batch_id})
    return OkResult(ok=True)


# ---------- expenses ----------
@router.get("/expenses", response_model=list[Expense], dependencies=[Depends(require_perm("expenses"))])
async def list_expenses():
    docs = await db.expenses.find({}, {"_id": 0}).sort([("date", -1), ("created_at", -1)]).to_list(5000)
    return [Expense(**d) for d in docs]


@router.post("/expenses", response_model=Expense, dependencies=[Depends(require_perm("expenses"))])
async def create_expense(body: ExpenseCreate):
    exp = Expense(**{**body.model_dump(), "date": body.date or today_iso()})
    await db.expenses.insert_one(exp.model_dump())
    return exp


@router.delete("/expenses/{expense_id}", response_model=OkResult, dependencies=[Depends(require_perm("expenses"))])
async def delete_expense(expense_id: str):
    if (await db.expenses.delete_one({"id": expense_id})).deleted_count == 0:
        raise HTTPException(status_code=404, detail="Expense not found")
    return OkResult(ok=True)

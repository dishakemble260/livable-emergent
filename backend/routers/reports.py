"""Profit & loss (monthly / yearly, per division) and multi-model AI business insights."""

import asyncio
import json
import os
import time
from collections import defaultdict
from typing import Literal, Optional

from emergentintegrations.llm.chat import LlmChat, StreamDone, TextDelta, UserMessage
from fastapi import APIRouter, Depends, HTTPException, Query

from lib.auth import require_perm
from lib.dates import today_iso
from lib.db import db
from lib.store import get_settings, list_rows
from models.ops import (
    CashFlow,
    DivisionSummary,
    InsightAnswer,
    InsightModel,
    InsightRequest,
    InsightRun,
    PnlReport,
    PnlRow,
)

router = APIRouter(tags=["reports"], dependencies=[Depends(require_perm("reports"))])
DIVISIONS = ["trade", "fabric", "wallpaper", "curtains", "manufacturing"]


def _finish(r: PnlRow) -> PnlRow:
    r.goods_profit = r.sales_revenue - r.cost_of_goods
    r.service_profit = r.service_income - r.service_cost
    r.net_profit = r.goods_profit + r.service_profit - r.expenses
    for f in PnlRow.model_fields:
        v = getattr(r, f)
        if isinstance(v, float):
            setattr(r, f, round(v, 2))
    return r


async def build_pnl(period: Literal["month", "year"], year: Optional[int], division: str) -> PnlReport:
    rows = await list_rows()
    div_of = {r.id: r.division for r in rows}
    key = (lambda d: d[:7]) if period == "month" else (lambda d: d[:4])
    in_scope = (lambda d: d.startswith(str(year))) if (period == "month" and year) else (lambda d: True)
    want = (lambda dv: True) if division == "all" else (lambda dv: dv == division)

    table: dict[str, PnlRow] = defaultdict(lambda: PnlRow(period=""))
    per_div: dict[str, dict[str, float]] = {d: defaultdict(float) for d in DIVISIONS}
    general_exp = 0.0

    async for s in db.sales.find({}, {"_id": 0}):
        dv = div_of.get(s["product_id"], "trade")
        if in_scope(s["date"]):
            per_div[dv]["rev"] += s["revenue"]
            per_div[dv]["cogs"] += s["cost"]
            per_div[dv]["disc"] += s["discount_amount"]
        if in_scope(s["date"]) and want(dv):
            r = table[key(s["date"])]
            r.sales_revenue += s["revenue"]
            r.cost_of_goods += s["cost"]
            r.discount_given += s["discount_amount"]
            r.sold_qty += s["qty"]
    async for j in db.services.find({}, {"_id": 0}):
        dv = j.get("division", "fabric")
        if in_scope(j["date"]):
            per_div[dv]["svc"] += j["amount"]
            per_div[dv]["svc_cost"] += j["labour_cost"]
            per_div[dv]["disc"] += j["discount_amount"]
        if in_scope(j["date"]) and want(dv):
            r = table[key(j["date"])]
            r.service_income += j["amount"]
            r.service_cost += j["labour_cost"]
            r.discount_given += j["discount_amount"]
    async for e in db.expenses.find({"kind": {"$nin": ["withdrawal", "investment", "restock"]}}, {"_id": 0}):
        dv = e.get("division", "general")
        if not in_scope(e["date"]):
            continue
        if dv == "general":
            general_exp += e["amount"]
        else:
            per_div[dv]["exp"] += e["amount"]
        if division == "all" or dv == division:
            table[key(e["date"])].expenses += e["amount"]

    out_rows = []
    for k in sorted(table):
        r = table[k]
        r.period = k
        out_rows.append(_finish(r))
    totals = PnlRow(period="Total")
    for r in out_rows:
        for f in ("sales_revenue", "cost_of_goods", "discount_given", "service_income", "service_cost", "expenses", "sold_qty"):
            setattr(totals, f, getattr(totals, f) + getattr(r, f))
    totals = _finish(totals)

    divisions = []
    for d in DIVISIONS:
        rs = [r for r in rows if r.division == d]
        a = per_div[d]
        gp = a["rev"] - a["cogs"]
        sp = a["svc"] - a["svc_cost"]
        divisions.append(DivisionSummary(
            division=d, product_count=len(rs),
            closing_qty=round(sum(r.closing_qty for r in rs), 3),
            closing_value=round(sum(r.closing_value for r in rs), 2),
            investment_value=round(sum(r.investment_value for r in rs), 2),
            sales_revenue=round(a["rev"], 2), goods_profit=round(gp, 2),
            discount_given=round(a["disc"], 2), service_income=round(a["svc"], 2),
            service_profit=round(sp, 2), expenses=round(a["exp"], 2),
            net_profit=round(gp + sp - a["exp"], 2),
        ))
    return PnlReport(
        period_type=period, year=year if period == "month" else None, division=division,
        rows=out_rows, totals=totals, divisions=divisions, general_expenses=round(general_exp, 2),
    )


@router.get("/reports/cash-flow", response_model=CashFlow)
async def cash_flow(month: str = Query(..., pattern=r"^\d{4}-\d{2}$")):
    """Profit in hand: money actually received vs. where it went (recorded transactions only)."""
    cf = CashFlow(period=month)
    async for o in db.orders.find({}, {"_id": 0, "payments": 1, "id": 1}):
        for p in o.get("payments", []):
            if p["date"].startswith(month):
                cf.received += p["amount"]
    async for sl in db.sales.find({"date": {"$regex": f"^{month}"}, "order_id": {"$in": [None, ""]}}, {"_id": 0}):
        cf.received += sl["revenue"]  # counter sales are paid on the spot
    async for j in db.services.find({"date": {"$regex": f"^{month}"}, "order_id": {"$in": [None, ""]}}, {"_id": 0}):
        cf.received += j["amount"]
    async for e in db.expenses.find({"date": {"$regex": f"^{month}"}}, {"_id": 0}):
        k = e.get("kind") or "expense"
        setattr(cf, k, getattr(cf, k) + e["amount"])
        if k == "expense":
            cf.by_category[e["category"]] = round(cf.by_category.get(e["category"], 0) + e["amount"], 2)
    rep = await build_pnl("month", int(month[:4]), "all")
    row = next((r for r in rep.rows if r.period == month), None)
    cf.accounting_profit = round(row.net_profit, 2) if row else 0
    for f in ("received", "expense", "withdrawal", "investment", "restock"):
        setattr(cf, f, round(getattr(cf, f), 2))
    cf.remaining = round(cf.received - cf.expense - cf.withdrawal - cf.investment - cf.restock, 2)
    return cf


@router.get("/reports/pnl", response_model=PnlReport)
async def pnl(
    period: Literal["month", "year"] = "month",
    year: Optional[int] = Query(None, ge=2000, le=2100),
    division: Literal["all", "trade", "fabric", "wallpaper", "curtains", "manufacturing"] = "all",
):
    if period == "month" and year is None:
        year = int(today_iso()[:4])
    return await build_pnl(period, year, division)


# ---------- AI insights ----------
INSIGHT_MODELS: dict[str, tuple[str, str]] = {
    "opus": ("anthropic", "claude-opus-5-5"),
    "sonnet": ("anthropic", "claude-sonnet-5-5"),
    "luna": ("openai", "gpt-6-luna"),
}

SYSTEM = (
    "You are a sharp retail and small-manufacturing business analyst for an Indian shop with four divisions: "
    "Trade (general goods in pieces), Fabric (sold in metres, plus stitching service), Wallpaper (sold in sqft, "
    "plus installation service) and Manufacturing (raw materials turned into finished products). "
    "Use only the numbers given. Be concrete: name product codes, amounts and percentages. "
    "Write plain text with short headings and '-' bullets; no tables, no markdown symbols like ** or #."
)

DEFAULT_QUESTION = (
    "Review the business. Cover: 1) overall profit & loss and the trend by month, 2) which division and products "
    "make or lose money, 3) discounts — are they too high anywhere, 4) stock: slow movers, low or negative stock, "
    "money stuck in closing stock, 5) manufacturing cost per unit vs MRP, 6) five specific actions for next month."
)


async def _context(year: Optional[int]) -> dict:
    s = await get_settings()
    rep = await build_pnl("month", year or int(today_iso()[:4]), "all")
    rows = await list_rows()
    batches = await db.production.find({}, {"_id": 0, "materials": 0}).sort("date", -1).to_list(30)
    services = await db.services.find({}, {"_id": 0}).sort("date", -1).to_list(50)
    exp_by_cat: dict[str, float] = defaultdict(float)
    async for e in db.expenses.find({"kind": {"$nin": ["withdrawal", "investment", "restock"]}}, {"_id": 0}):
        exp_by_cat[e["category"]] += e["amount"]
    return {
        "currency": s.currency,
        "today": today_iso(),
        "pricing_defaults": s.model_dump(),
        "monthly_pnl": [r.model_dump() for r in rep.rows],
        "pnl_totals": rep.totals.model_dump(),
        "divisions": [d.model_dump() for d in rep.divisions],
        "general_expenses": rep.general_expenses,
        "expenses_by_category": {k: round(v, 2) for k, v in exp_by_cat.items()},
        "products": [
            {k: getattr(r, k) for k in ("code", "name", "division", "kind", "unit", "in_qty", "sold_qty", "used_qty",
                                         "closing_qty", "base_cost", "mrp", "sold_value", "profit", "discount_given")}
            for r in rows[:300]
        ],
        "recent_production": batches,
        "low_stock": [
            {"code": r.code, "name": r.name, "division": r.division, "unit": r.unit,
             "closing_qty": r.closing_qty, "min_stock": r.min_stock}
            for r in rows if r.low_stock
        ],
        "recent_services": [{k: j[k] for k in ("date", "division", "service_type", "qty", "unit", "rate", "amount", "discount_amount", "profit")} for j in services],
    }


async def _ask(model: InsightModel, prompt: str) -> InsightAnswer:
    provider, name = INSIGHT_MODELS[model]
    t0 = time.time()
    text = ""
    try:
        chat = LlmChat(
            api_key=os.environ.get("EMERGENT_LLM_KEY", ""),
            session_id=f"insight-{model}-{time.time_ns()}",
            system_message=SYSTEM,
        ).with_model(provider, name)
        async def run() -> str:
            out = ""
            async for ev in chat.stream_message(UserMessage(text=prompt)):
                if isinstance(ev, TextDelta):
                    out += ev.content
                elif isinstance(ev, StreamDone):
                    out = ev.content or out
                    break
            return out
        text = await asyncio.wait_for(run(), timeout=300)
        return InsightAnswer(model=model, model_name=name, status="done", text=text.strip(), seconds=round(time.time() - t0, 1))
    except Exception as exc:
        return InsightAnswer(model=model, model_name=name, status="error", text=text,
                             error=str(exc) or type(exc).__name__, seconds=round(time.time() - t0, 1))


_tasks: set[asyncio.Task] = set()  # keep references so background runs are not garbage-collected


async def _process(run_id: str, prompt: str, models: list[InsightModel]) -> None:
    async def one(m: InsightModel) -> None:
        ans = await _ask(m, prompt)
        await db.insights.update_one({"id": run_id, "answers.model": m}, {"$set": {"answers.$": ans.model_dump()}})

    await asyncio.gather(*(one(m) for m in models))
    await db.insights.update_one({"id": run_id}, {"$set": {"status": "done"}})


@router.post("/insights", response_model=InsightRun)
async def run_insights(body: InsightRequest):
    """Starts the analysis in the background; poll GET /insights/{id} — each model's answer lands as it finishes."""
    ctx = await _context(body.year)
    question = body.question.strip() or DEFAULT_QUESTION
    prompt = f"QUESTION:\n{question}\n\nBUSINESS DATA (JSON):\n{json.dumps(ctx, default=str)}"
    models: list[InsightModel] = list(dict.fromkeys(body.models))
    run = InsightRun(
        question=question,
        answers=[InsightAnswer(model=m, model_name=INSIGHT_MODELS[m][1]) for m in models],
    )
    await db.insights.insert_one(run.model_dump())
    task = asyncio.create_task(_process(run.id, prompt, models))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    return run


@router.get("/insights", response_model=list[InsightRun])
async def list_insights():
    docs = await db.insights.find({}, {"_id": 0}).sort("created_at", -1).to_list(20)
    return [InsightRun(**d) for d in docs]


@router.get("/insights/{run_id}", response_model=InsightRun)
async def get_insight(run_id: str):
    doc = await db.insights.find_one({"id": run_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Insight run not found")
    return InsightRun(**doc)

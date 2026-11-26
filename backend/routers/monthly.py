"""Monthly AI business review: all three models review last month vs the month before; saved + emailed."""

import asyncio
import hmac
import json
import logging
import os
from html import escape

from fastapi import APIRouter, Depends, HTTPException, Request

from lib.auth import require_perm
from lib.dates import today_iso
from lib.auth import entitlement_active
from lib.db import db
from lib.tenant import company_scope
from lib.email import EmailError, send_email
from lib.store import get_settings
from models.ops import InsightAnswer, InsightRun, MonthlyTrigger
from routers.reports import INSIGHT_MODELS, _ask, _context, build_pnl

logger = logging.getLogger(__name__)
router = APIRouter(tags=["monthly"])
_tasks: set[asyncio.Task] = set()
MODELS_ORDER = ["opus", "sonnet", "luna"]
LABELS = {"opus": "Claude Opus 5.5", "sonnet": "Claude Sonnet 5.5", "luna": "GPT-6 Luna"}


def _prev_month(ym: str) -> str:
    y, m = int(ym[:4]), int(ym[5:7])
    return f"{y - 1}-12" if m == 1 else f"{y}-{m - 1:02d}"


def review_period(today: str) -> str:
    """On the 1st (or any day) the review covers the previous full month."""
    return _prev_month(today[:7])


async def _month_row(ym: str) -> dict:
    rep = await build_pnl("month", int(ym[:4]), "all")
    row = next((r for r in rep.rows if r.period == ym), None)
    return row.model_dump() if row else {"period": ym, "note": "no activity"}


def _email_html(run: InsightRun, cur: dict, prev: dict, currency: str, shop: str) -> str:
    def money(v) -> str:
        return f"{currency}{float(v or 0):,.2f}"
    rows = [("Sales", "sales_revenue"), ("Goods profit", "goods_profit"), ("Discount given", "discount_given"),
            ("Service income", "service_income"), ("Expenses", "expenses"), ("Net profit / loss", "net_profit")]
    table = "".join(
        f'<tr><td style="padding:6px 10px;border-bottom:1px solid #e5e7eb">{label}</td>'
        f'<td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;text-align:right">{money(cur.get(k))}</td>'
        f'<td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;text-align:right;color:#6b7280">{money(prev.get(k))}</td></tr>'
        for label, k in rows
    )
    reviews = ""
    for a in run.answers:
        body = escape(a.text.replace("**", "")).replace("\n", "<br>") if a.status == "done" else \
            f'<span style="color:#b91c1c">This model could not answer this month ({escape(a.error[:120])}).</span>'
        reviews += (f'<h3 style="margin:24px 0 8px;font-size:16px;color:#111827">{escape(LABELS[a.model])}</h3>'
                    f'<div style="font-size:14px;line-height:1.6;color:#1f2937">{body}</div>')
    return (
        '<table role="presentation" width="100%" style="background:#f8fafc"><tr><td style="padding:24px;font-family:Arial,sans-serif">'
        f'<h2 style="margin:0 0 4px;color:#111827">Monthly business review — {escape(run.period)}</h2>'
        f'<p style="margin:0 0 16px;color:#6b7280;font-size:13px">{escape(shop)} · compared with {escape(prev.get("period", ""))}</p>'
        '<table role="presentation" style="border-collapse:collapse;background:#ffffff;font-size:14px;min-width:360px">'
        f'<tr><th style="padding:6px 10px;text-align:left"></th><th style="padding:6px 10px;text-align:right">{escape(run.period)}</th>'
        f'<th style="padding:6px 10px;text-align:right;color:#6b7280">{escape(prev.get("period", ""))}</th></tr>{table}</table>'
        f'{reviews}'
        f'<p style="margin-top:28px;font-size:12px;color:#9ca3af">Sent automatically by {escape(os.environ.get("EMAIL_FROM_NAME", "Bill2Stock"))} on the 1st of every month. '
        'Open AI Insights in the app to read past reviews.</p></td></tr></table>'
    )


async def _run_monthly(run: InsightRun, prompt: str, cur: dict, prev: dict) -> None:
    # "one after another": models run in sequence so the email reads in a fixed order
    for m in MODELS_ORDER:
        ans = await _ask(m, prompt)  # type: ignore[arg-type]
        await db.insights.update_one({"id": run.id, "answers.model": m}, {"$set": {"answers.$": ans.model_dump()}})
    doc = await db.insights.find_one({"id": run.id}, {"_id": 0})
    final = InsightRun(**doc)
    s = await get_settings()
    status = "skipped: no email set"
    if s.report_email:
        try:
            await send_email(to=s.report_email, subject=f"{s.shop_name}: business review for {final.period}",
                             html=_email_html(final, cur, prev, s.currency, s.shop_name))
            status = "sent"
        except (EmailError, ValueError, KeyError) as exc:
            status = f"failed: {exc}"
    await db.insights.update_one({"id": run.id}, {"$set": {"status": "done", "email_status": status, "email_to": s.report_email}})


async def start_monthly(force: bool) -> MonthlyTrigger:
    s = await get_settings()
    period = review_period(today_iso())
    if not force:
        if not s.monthly_report_enabled:
            return MonthlyTrigger(started=False, period=period, message="Monthly review is turned off in Settings")
        if await db.insights.find_one({"kind": "monthly", "period": period}):
            return MonthlyTrigger(started=False, period=period, message="Review for this month already done")
    prev_p = _prev_month(period)
    cur, prev = await _month_row(period), await _month_row(prev_p)
    ctx = await _context(int(period[:4]))
    question = (f"Monthly review of {period} compared with {prev_p}. Explain what changed and why: income, goods profit, "
                f"discounts, services, expenses and net profit by division; best and worst products; LOW-STOCK items "
                f"(listed under low_stock: say how much to reorder for each); other stock to reorder or "
                f"clear; manufacturing cost per unit vs MRP; then 5 specific actions for next month.")
    prompt = (f"QUESTION:\n{question}\n\nTHIS MONTH ({period}) P&L:\n{json.dumps(cur)}\n\nPREVIOUS MONTH ({prev_p}) P&L:\n"
              f"{json.dumps(prev)}\n\nFULL BUSINESS DATA (JSON):\n{json.dumps(ctx, default=str)}")
    run = InsightRun(question=question, kind="monthly", period=period, email_to=s.report_email,
                     answers=[InsightAnswer(model=m, model_name=INSIGHT_MODELS[m][1]) for m in MODELS_ORDER])  # type: ignore[arg-type]
    await db.insights.insert_one(run.model_dump())
    task = asyncio.create_task(_run_monthly(run, prompt, cur, prev))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    return MonthlyTrigger(started=True, period=period, run_id=run.id, message="Review started")


@router.post("/insights/monthly/run-now", response_model=MonthlyTrigger, dependencies=[Depends(require_perm("reports"))])
async def run_now():
    """Owner-triggered: run (or re-run) last month's review right away and email it."""
    return await start_monthly(force=True)


@router.post("/cron/monthly-review", response_model=MonthlyTrigger)
async def cron_monthly_review(request: Request):
    # Cron endpoints must ack 2xx immediately; enqueue/background the actual work.
    secret = os.environ.get("WEBHOOK_CRON_SECRET", "")
    auth = request.headers.get("authorization", "")
    token = auth[7:] if auth.lower().startswith("bearer ") else ""
    if not secret or not token or not hmac.compare_digest(token, secret):
        raise HTTPException(status_code=401, detail="Unauthorized")
    try:
        envelope = await request.json()
    except Exception:
        envelope = None
    if envelope is not None and not isinstance(envelope, dict):
        raise HTTPException(status_code=400, detail="Invalid body")
    run_key = request.headers.get("x-webhook-id") or (envelope or {}).get("run_id") or ""
    if run_key and await db.cron_runs.find_one({"run_id": run_key}):
        return MonthlyTrigger(started=False, period=review_period(today_iso()), message="Duplicate delivery")
    if run_key:
        await db.cron_runs.insert_one({"run_id": run_key, "job": "monthly-review", "at": today_iso()})
    # each active company gets its own review; period-level idempotency lives in start_monthly
    started, period = 0, review_period(today_iso())
    async for c in db.companies.find({"archived": {"$ne": True}}, {"_id": 0}):
        acc = await db.accounts.find_one({"id": c["account_id"]}, {"_id": 0}) or {}
        if not entitlement_active(acc):
            continue
        with company_scope(c["id"]):  # background task copies this context
            res = await start_monthly(force=False)
        started += int(res.started)
    return MonthlyTrigger(started=started > 0, period=period, message=f"Reviews started for {started} companies")

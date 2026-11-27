"""GST summary: CGST / SGST / IGST collected per month from tax invoices, with an Excel export for filing."""

import io
import re
from collections import defaultdict

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse

from lib.auth import require_perm
from lib.dates import today_iso
from lib.db import db
from lib.store import get_settings
from models.closing import GstHsnRow, GstInvoiceRow, GstMonth, GstTotals, GstYear
from models.ops import Order

router = APIRouter(tags=["gst"], dependencies=[Depends(require_perm("reports"))])
r2 = lambda v: round(v + 0.0, 2)  # noqa: E731
MONTH_RE = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")


def _split(o: Order, tax: float) -> tuple[float, float, float]:
    """(cgst, sgst, igst) for an amount of tax on this bill."""
    if o.igst:
        return 0.0, 0.0, tax
    half = r2(tax / 2)
    return half, r2(tax - half), 0.0


def _invoice_row(o: Order) -> GstInvoiceRow:
    return GstInvoiceRow(
        order_id=o.id, bill_no=o.bill_no, date=o.date, customer=o.customer_name, gstin=o.customer_gstin,
        type="B2B" if o.customer_gstin else "B2C", supply="Inter-state" if o.igst else "Intra-state",
        taxable=o.taxable_total, cgst=o.cgst, sgst=o.sgst, igst=o.igst_amount, tax=o.tax_total, invoice_value=o.grand_total,
    )


def _totals(period: str, rows: list[GstInvoiceRow]) -> GstTotals:
    return GstTotals(
        period=period, invoices=len(rows),
        taxable=r2(sum(r.taxable for r in rows)), cgst=r2(sum(r.cgst for r in rows)), sgst=r2(sum(r.sgst for r in rows)),
        igst=r2(sum(r.igst for r in rows)), tax=r2(sum(r.tax for r in rows)), invoice_value=r2(sum(r.invoice_value for r in rows)),
    )


async def _gst_orders(prefix: str) -> list[Order]:
    docs = await db.orders.find({"gst_invoice": True, "date": {"$regex": f"^{re.escape(prefix)}"}}, {"_id": 0}).sort(
        [("date", 1), ("bill_no", 1)]).to_list(20000)
    return [Order(**d) for d in docs]


@router.get("/reports/gst", response_model=GstYear)
async def gst_year(year: int | None = Query(None, ge=2000, le=2100)):
    y = year or int(today_iso()[:4])
    by_month: dict[str, list[GstInvoiceRow]] = defaultdict(list)
    for o in await _gst_orders(f"{y}-"):
        by_month[o.date[:7]].append(_invoice_row(o))
    months = [_totals(f"{y}-{m:02d}", by_month.get(f"{y}-{m:02d}", [])) for m in range(1, 13)]
    return GstYear(year=y, months=months, totals=_totals("total", [r for rows in by_month.values() for r in rows]))


async def _month(month: str) -> GstMonth:
    if not MONTH_RE.match(month):
        raise HTTPException(status_code=400, detail="Month must look like 2026-01")
    orders = await _gst_orders(month)
    invoices = [_invoice_row(o) for o in orders]
    hsn: dict[tuple[str, float, str], dict] = {}
    for o in orders:
        for ln in o.lines:
            key = (ln.hsn or "—", ln.gst_pct, ln.unit)
            h = hsn.setdefault(key, {"description": ln.description, "qty": 0.0, "taxable": 0.0, "tax": 0.0, "cgst": 0.0, "sgst": 0.0, "igst": 0.0})
            c, s, i = _split(o, ln.tax)
            h["qty"] += ln.qty
            h["taxable"] += ln.taxable
            h["tax"] += ln.tax
            h["cgst"] += c
            h["sgst"] += s
            h["igst"] += i
    hsn_rows = [
        GstHsnRow(hsn=k[0], gst_pct=k[1], unit=k[2], description=v["description"], qty=round(v["qty"], 3),
                  taxable=r2(v["taxable"]), cgst=r2(v["cgst"]), sgst=r2(v["sgst"]), igst=r2(v["igst"]), tax=r2(v["tax"]))
        for k, v in sorted(hsn.items(), key=lambda kv: (kv[0][0], kv[0][1]))
    ]
    non_gst = await db.orders.count_documents({"gst_invoice": {"$ne": True}, "date": {"$regex": f"^{re.escape(month)}"}})
    return GstMonth(period=month, invoices=invoices, hsn=hsn_rows, totals=_totals(month, invoices),
                    b2b_count=sum(1 for r in invoices if r.type == "B2B"), b2c_count=sum(1 for r in invoices if r.type == "B2C"),
                    non_gst_bills=non_gst)


@router.get("/reports/gst/month", response_model=GstMonth)
async def gst_month(month: str = Query(...)):
    return await _month(month)


@router.get("/reports/gst/export")
async def gst_export(month: str = Query(...)):
    rep = await _month(month)
    s = await get_settings()
    t = rep.totals
    summary = pd.DataFrame([
        ("Shop", s.shop_name), ("Shop GSTIN", s.gstin), ("Period", rep.period),
        ("Tax invoices", t.invoices), ("B2B invoices", rep.b2b_count), ("B2C invoices", rep.b2c_count),
        ("Taxable value", t.taxable), ("CGST", t.cgst), ("SGST", t.sgst), ("IGST", t.igst),
        ("Total GST", t.tax), ("Invoice value", t.invoice_value), ("Bills without tax invoice", rep.non_gst_bills),
    ], columns=["Item", "Value"])
    invoices = pd.DataFrame([{
        "Invoice No": r.bill_no, "Date": r.date, "Customer": r.customer, "Customer GSTIN": r.gstin, "Type": r.type,
        "Supply": r.supply, "Taxable Value": r.taxable, "CGST": r.cgst, "SGST": r.sgst, "IGST": r.igst,
        "Total GST": r.tax, "Invoice Value": r.invoice_value,
    } for r in rep.invoices], columns=["Invoice No", "Date", "Customer", "Customer GSTIN", "Type", "Supply", "Taxable Value",
                                       "CGST", "SGST", "IGST", "Total GST", "Invoice Value"])
    hsn = pd.DataFrame([{
        "HSN/SAC": h.hsn, "Description": h.description, "GST %": h.gst_pct, "UQC": h.unit, "Total Qty": h.qty,
        "Taxable Value": h.taxable, "CGST": h.cgst, "SGST": h.sgst, "IGST": h.igst, "Total GST": h.tax,
    } for h in rep.hsn], columns=["HSN/SAC", "Description", "GST %", "UQC", "Total Qty", "Taxable Value", "CGST", "SGST", "IGST", "Total GST"])
    buf = io.BytesIO()
    with pd.ExcelWriter(buf, engine="openpyxl") as xw:
        summary.to_excel(xw, index=False, sheet_name="Summary")
        invoices.to_excel(xw, index=False, sheet_name="Invoices")
        if len(invoices):
            invoices[invoices["Type"] == "B2B"].to_excel(xw, index=False, sheet_name="B2B (GSTR-1 4A)")
            invoices[invoices["Type"] != "B2B"].to_excel(xw, index=False, sheet_name="B2C (GSTR-1 7)")
        pd.DataFrame([("3.1(a) Outward taxable supplies", t.taxable, t.igst, t.cgst, t.sgst)],
                     columns=["GSTR-3B section", "Taxable value", "IGST", "CGST", "SGST"]).to_excel(xw, index=False, sheet_name="GSTR-3B prep")
        hsn.to_excel(xw, index=False, sheet_name="HSN Summary")
    buf.seek(0)
    return StreamingResponse(
        buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="gst-{rep.period}.xlsx"'},
    )

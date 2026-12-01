"""Purchase GST register + input-tax summary (GSTR-3B 4A(5) prep) built from recorded supplier bills."""

import io
from collections import defaultdict

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse

from lib.auth import require_perm
from lib.db import db
from models.purchase_bill import PurchaseBill, PurchaseBillHeader, PurchaseBillLine, PurchaseHsnRow, PurchaseRegister

router = APIRouter(tags=["purchase-register"])
r2 = lambda v: round(v + 0.0, 2)  # noqa: E731


async def bill_exists(supplier: str, bill_no: str) -> str:
    """Returns the existing record's reference when this supplier bill was already entered, else ''."""
    if not bill_no.strip():
        return ""
    d = await db.purchase_bills.find_one({"supplier_key": supplier.strip().lower(), "bill_no": bill_no.strip()}, {"po_no": 1, "source": 1})
    return (d.get("po_no") or "a scanned bill") if d else ""


async def record_bill(head: PurchaseBillHeader, lines: list[PurchaseBillLine], source: str, po_no: str = "") -> PurchaseBill | None:
    if not head.bill_no.strip() or not lines:
        return None
    for ln in lines:
        ln.taxable = r2(ln.qty * ln.rate)
        ln.tax = r2(ln.taxable * ln.gst_pct / 100)
    taxable = r2(sum(ln.taxable for ln in lines))
    tax = r2(sum(ln.tax for ln in lines))
    b = PurchaseBill(**head.model_dump(), source=source, po_no=po_no, lines=lines, taxable=taxable,
                     cgst=0 if head.igst else r2(tax / 2), sgst=0 if head.igst else r2(tax / 2), igst_amount=tax if head.igst else 0,
                     total=r2(taxable + tax))
    await db.purchase_bills.insert_one({**b.model_dump(), "supplier_key": head.supplier.strip().lower()})
    return b


async def _register(month: str) -> PurchaseRegister:
    docs = await db.purchase_bills.find({"$or": [{"bill_date": {"$regex": f"^{month}"}}, {"bill_date": "", "created_at": {"$regex": f"^{month}"}}]},
                                        {"_id": 0}).sort("bill_date", 1).to_list(5000)
    bills = [PurchaseBill(**d) for d in docs]
    hsn: dict[str, list[float]] = defaultdict(lambda: [0.0, 0.0])
    for b in bills:
        for ln in b.lines:
            hsn[ln.hsn or "—"][0] += ln.taxable
            hsn[ln.hsn or "—"][1] += ln.tax
    out_tax = 0.0
    async for o in db.orders.find({"date": {"$regex": f"^{month}"}, "gst_invoice": True}, {"_id": 0, "tax_total": 1}):
        out_tax += o.get("tax_total", 0)
    itc = r2(sum(b.cgst + b.sgst + b.igst_amount for b in bills))
    return PurchaseRegister(period=month, bills=bills, taxable=r2(sum(b.taxable for b in bills)), cgst=r2(sum(b.cgst for b in bills)),
                            sgst=r2(sum(b.sgst for b in bills)), igst=r2(sum(b.igst_amount for b in bills)), total_itc=itc,
                            output_tax=r2(out_tax), net_payable=r2(out_tax - itc),
                            hsn=[PurchaseHsnRow(hsn=k, taxable=r2(v[0]), tax=r2(v[1])) for k, v in sorted(hsn.items())])


@router.get("/reports/purchases", response_model=PurchaseRegister, dependencies=[Depends(require_perm("reports"))])
async def purchase_register(month: str = Query(..., pattern=r"^\d{4}-\d{2}$")):
    return await _register(month)


@router.get("/reports/purchases/export", dependencies=[Depends(require_perm("reports"))])
async def export_purchase_register(month: str = Query(..., pattern=r"^\d{4}-\d{2}$")):
    rep = await _register(month)
    safe = lambda v: f"'{v}" if isinstance(v, str) and v[:1] in "=+-@" else v  # noqa: E731
    bills = pd.DataFrame([{k: safe(v) for k, v in {
        "Bill date": b.bill_date, "Bill no": b.bill_no, "Supplier": b.supplier, "Supplier GSTIN": b.supplier_gstin, "Source": b.source,
        "PO": b.po_no, "Taxable": b.taxable, "CGST": b.cgst, "SGST": b.sgst, "IGST": b.igst_amount, "Total": b.total}.items()} for b in rep.bills])
    lines = pd.DataFrame([{"Bill no": b.bill_no, "Supplier": safe(b.supplier), "Code": ln.code, "Item": safe(ln.name), "HSN": ln.hsn, "Qty": ln.qty,
                           "Unit": ln.unit, "Rate excl GST": ln.rate, "Taxable": ln.taxable, "GST %": ln.gst_pct, "GST": ln.tax}
                          for b in rep.bills for ln in b.lines])
    buf = io.BytesIO()
    with pd.ExcelWriter(buf, engine="openpyxl") as xw:
        bills.to_excel(xw, index=False, sheet_name="Purchase register")
        lines.to_excel(xw, index=False, sheet_name="Purchase lines")
        pd.DataFrame([h.model_dump() for h in rep.hsn]).to_excel(xw, index=False, sheet_name="HSN summary (inward)")
        pd.DataFrame([("4(A)(5) All other ITC", rep.igst, rep.cgst, rep.sgst), ("Output GST on sales", "", "", rep.output_tax),
                      ("Indicative net payable (output − ITC)", "", "", rep.net_payable)],
                     columns=["GSTR-3B", "IGST", "CGST", "SGST / total"]).to_excel(xw, index=False, sheet_name="ITC summary")
    buf.seek(0)
    return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f'attachment; filename="purchase-register-{month}.xlsx"'})


__all__ = ["router", "record_bill", "bill_exists", "HTTPException"]

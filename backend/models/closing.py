"""GST summary (for filing) and the daily closing summary."""

from pydantic import BaseModel


class GstTotals(BaseModel):
    period: str  # YYYY-MM, or "total"
    invoices: int
    taxable: float
    cgst: float
    sgst: float
    igst: float
    tax: float
    invoice_value: float


class GstYear(BaseModel):
    year: int
    months: list[GstTotals]  # all 12 months, Jan..Dec
    totals: GstTotals


class GstInvoiceRow(BaseModel):
    order_id: str
    bill_no: str
    date: str
    customer: str
    gstin: str
    type: str  # "B2B" (customer has GSTIN) or "B2C"
    supply: str  # "Intra-state" (CGST+SGST) or "Inter-state" (IGST)
    taxable: float
    cgst: float
    sgst: float
    igst: float
    tax: float
    invoice_value: float


class GstHsnRow(BaseModel):
    hsn: str
    description: str
    gst_pct: float
    qty: float
    unit: str
    taxable: float
    cgst: float
    sgst: float
    igst: float
    tax: float


class GstMonth(BaseModel):
    period: str
    invoices: list[GstInvoiceRow]
    hsn: list[GstHsnRow]
    totals: GstTotals
    b2b_count: int
    b2c_count: int
    non_gst_bills: int  # bills that month made without a tax invoice


class ModeTotal(BaseModel):
    mode: str
    amount: float
    count: int


class DailyPayment(BaseModel):
    order_id: str
    bill_no: str
    customer: str
    mode: str
    amount: float
    note: str


class DailyBill(BaseModel):
    order_id: str
    bill_no: str
    customer: str
    grand_total: float
    balance: float
    gst_invoice: bool


class DailyDelivery(BaseModel):
    order_id: str
    bill_no: str
    customer: str
    due_date: str


class DailyClosing(BaseModel):
    date: str
    collections: list[ModeTotal]  # cash, upi, card, bank (always all four)
    collected_total: float
    payments: list[DailyPayment]
    bills: list[DailyBill]
    billed_total: float
    deliveries: list[DailyDelivery]
    due_pending: int  # bills due on/before this date and not yet delivered
    counter_sales_count: int  # Sales-page entries not on any bill
    counter_sales_total: float
    expenses_total: float

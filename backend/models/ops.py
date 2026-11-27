"""Service jobs (stitching / installation), production batches and expenses."""

import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, Field, model_validator

from models.product import Division

ServiceDivision = Literal["fabric", "wallpaper", "curtains", "trade", "manufacturing"]
ExpenseDivision = Literal["general", "trade", "fabric", "wallpaper", "curtains", "manufacturing"]


def _id() -> str:
    return str(uuid.uuid4())


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class ServiceCreate(BaseModel):
    division: ServiceDivision = "fabric"
    service_type: str = Field(min_length=1, max_length=60)  # e.g. Stitching, Installation
    date: Optional[str] = None
    qty: float = Field(gt=0)
    unit: str = Field("mtr", min_length=1, max_length=12)
    rate: float = Field(ge=0)  # per unit of work
    discount_pct: float = Field(0, ge=0, le=100)
    labour_cost: float = Field(0, ge=0)
    customer: str = Field("", max_length=100)
    note: str = Field("", max_length=200)


class ServiceJob(ServiceCreate):
    id: str = Field(default_factory=_id)
    date: str
    gross: float
    discount_amount: float
    amount: float
    profit: float
    order_id: str = ""  # set when the job belongs to a customer bill
    created_at: str = Field(default_factory=_now)


class MaterialUseIn(BaseModel):
    product_id: str
    qty: float = Field(gt=0)


class MaterialUse(BaseModel):
    product_id: str
    code: str
    name: str
    unit: str
    qty: float
    unit_cost: float
    cost: float


class ProductionCreate(BaseModel):
    date: Optional[str] = None
    finished_product_id: str
    qty_produced: float = Field(gt=0)
    materials: list[MaterialUseIn] = Field(min_length=1)
    labour_cost: float = Field(0, ge=0)
    overhead_cost: float = Field(0, ge=0)
    services: list["ServiceCost"] = []  # polishing, transport, stitching … with provider and payment
    note: str = Field("", max_length=200)


class ServiceCost(BaseModel):
    category: str = Field(min_length=1, max_length=40)  # Labour, Transportation, Stitching, Polishing, Installation, Other
    provider: str = Field("", max_length=80)
    amount: float = Field(gt=0)
    paid: float = Field(0, ge=0)


class ProductionBatch(BaseModel):
    id: str = Field(default_factory=_id)
    date: str
    finished_product_id: str
    finished_code: str
    finished_name: str
    finished_unit: str
    qty_produced: float
    materials: list[MaterialUse]
    material_cost: float
    labour_cost: float
    overhead_cost: float
    services: list[ServiceCost] = []
    services_cost: float = 0
    total_cost: float
    unit_cost: float
    note: str = ""
    created_at: str = Field(default_factory=_now)


class ExpenseCreate(BaseModel):
    date: Optional[str] = None
    category: str = Field(min_length=1, max_length=60)
    division: ExpenseDivision = "general"
    amount: float = Field(gt=0)
    note: str = Field("", max_length=200)
    # expense = running cost (in P&L); the others are money moved out of profit, NOT expenses
    kind: Literal["expense", "withdrawal", "investment", "restock"] = "expense"


class Expense(ExpenseCreate):
    id: str = Field(default_factory=_id)
    date: str
    created_at: str = Field(default_factory=_now)


class CashFlow(BaseModel):
    period: str
    received: float = 0  # cash/UPI/card/bank actually received
    expense: float = 0
    withdrawal: float = 0  # personal withdrawals
    investment: float = 0  # invested in other things
    restock: float = 0  # reinvested in stock
    remaining: float = 0  # business cash left from this month's transactions
    accounting_profit: float = 0  # net profit from P&L (includes unpaid bills)
    by_category: dict[str, float] = {}


class PnlRow(BaseModel):
    period: str
    sales_revenue: float = 0
    cost_of_goods: float = 0
    goods_profit: float = 0
    discount_given: float = 0
    service_income: float = 0
    service_cost: float = 0
    service_profit: float = 0
    expenses: float = 0
    net_profit: float = 0
    sold_qty: float = 0


class DivisionSummary(BaseModel):
    division: Division
    product_count: int
    closing_qty: float
    closing_value: float
    investment_value: float
    sales_revenue: float
    goods_profit: float
    discount_given: float
    service_income: float
    service_profit: float
    expenses: float
    net_profit: float


class PnlReport(BaseModel):
    period_type: Literal["month", "year"]
    year: Optional[int]
    division: str
    rows: list[PnlRow]
    totals: PnlRow
    divisions: list[DivisionSummary]
    general_expenses: float


InsightModel = Literal["opus", "sonnet", "luna"]


class InsightRequest(BaseModel):
    models: list[InsightModel] = Field(min_length=1, max_length=3)
    question: str = Field("", max_length=1000)
    year: Optional[int] = None


class InsightAnswer(BaseModel):
    model: InsightModel
    model_name: str
    status: Literal["pending", "done", "error"] = "pending"
    text: str = ""
    error: str = ""
    seconds: float = 0


class InsightRun(BaseModel):
    id: str = Field(default_factory=_id)
    question: str
    status: Literal["running", "done"] = "running"
    answers: list[InsightAnswer]
    kind: Literal["manual", "monthly"] = "manual"
    period: str = ""  # monthly review: the YYYY-MM reviewed
    email_to: str = ""
    email_status: str = ""  # "", "sent", "skipped: …", "failed: …"
    created_at: str = Field(default_factory=_now)


class MonthlyTrigger(BaseModel):
    started: bool
    period: str
    run_id: str = ""
    message: str = ""


# ---------- customer bills (goods + services on one bill) ----------
class OrderGoodsIn(BaseModel):
    product_id: str
    qty: float = Field(gt=0)
    discount_pct: float = Field(0, ge=0, le=100)


class OrderServiceIn(BaseModel):
    division: ServiceDivision = "fabric"
    service_type: str = Field(min_length=1, max_length=60)
    qty: float = Field(gt=0)
    unit: str = Field("mtr", min_length=1, max_length=12)
    rate: float = Field(ge=0)
    discount_pct: float = Field(0, ge=0, le=100)
    labour_cost: float = Field(0, ge=0)
    note: str = Field("", max_length=200)


class OrderCreate(BaseModel):
    customer_name: str = Field(min_length=1, max_length=100)
    customer_phone: str = Field("", max_length=20)
    date: Optional[str] = None
    goods: list[OrderGoodsIn] = []
    services: list[OrderServiceIn] = []
    advance_paid: float = Field(0, ge=0)
    advance_mode: Literal["cash", "upi", "card", "bank"] = "cash"
    note: str = Field("", max_length=300)
    due_date: str = Field("", max_length=10)  # ready-by date ("" = no delivery tracking)
    gst_invoice: bool = False
    gst_mode: Literal["inclusive", "exclusive"] = "inclusive"
    igst: bool = False
    customer_gstin: str = Field("", max_length=15)
    discount_category: str = Field("", max_length=40)
    allow_loss: bool = False  # owner/admin confirmed selling below cost


PaymentMode = Literal["cash", "upi", "card", "bank"]


def guess_mode(note: str) -> PaymentMode:
    """Older payments stored the mode only in the free-text note."""
    n = note.lower()
    for key, mode in (("upi", "upi"), ("gpay", "upi"), ("phonepe", "upi"), ("paytm", "upi"),
                      ("card", "card"), ("bank", "bank"), ("neft", "bank"), ("imps", "bank"), ("cheque", "bank")):
        if key in n:
            return mode  # type: ignore[return-value]
    return "cash"


class Payment(BaseModel):
    id: str = Field(default_factory=_id)
    date: str
    amount: float
    note: str = ""
    mode: PaymentMode = "cash"

    @model_validator(mode="before")
    @classmethod
    def _legacy_mode(cls, data):
        if isinstance(data, dict) and not data.get("mode"):
            data = {**data, "mode": guess_mode(str(data.get("note", "")))}
        return data


class PaymentCreate(BaseModel):
    amount: float = Field(gt=0)
    date: Optional[str] = None
    note: str = Field("", max_length=100)
    mode: PaymentMode = "cash"


OrderStatus = Literal["pending", "ready", "delivered"]


class OrderStatusUpdate(BaseModel):
    status: OrderStatus


class OrderLine(BaseModel):
    kind: Literal["goods", "service"]
    ref_id: str  # sale id or service job id
    code: str = ""
    description: str
    qty: float
    unit: str
    rate: float  # MRP per unit (goods) or rate per unit of work (service)
    discount_pct: float
    discount_amount: float
    amount: float  # price charged after discount (before any GST added on top)
    hsn: str = ""
    gst_pct: float = 0
    taxable: float = 0
    tax: float = 0
    line_total: float = 0


class Order(BaseModel):
    id: str = Field(default_factory=_id)
    bill_no: str
    date: str
    customer_name: str
    customer_phone: str = ""
    lines: list[OrderLine]
    goods_total: float
    service_total: float
    discount_total: float
    grand_total: float
    advance_paid: float
    balance: float
    note: str = ""
    due_date: str = ""
    status: OrderStatus = "pending"
    delivered_on: str = ""  # date the bill was marked delivered
    gst_invoice: bool = False
    gst_mode: Literal["inclusive", "exclusive"] = "inclusive"
    igst: bool = False
    customer_gstin: str = ""
    taxable_total: float = 0
    cgst: float = 0
    sgst: float = 0
    igst_amount: float = 0
    tax_total: float = 0
    payments: list[Payment] = []
    paid_total: float = 0
    archived: bool = False
    created_at: str = Field(default_factory=_now)


class CustomerSummary(BaseModel):
    key: str
    name: str
    phone: str
    bills: int
    total_billed: float
    total_paid: float
    balance: float
    last_date: str
    pending_deliveries: int
    order_ids: list[str]


ProductionCreate.model_rebuild()

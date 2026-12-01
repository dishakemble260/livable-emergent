"""Purchase register: one record per supplier bill (from a received PO or a scanned/imported bill). Input GST for the CA."""

import uuid
from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, Field


class PurchaseBillLine(BaseModel):
    code: str = ""
    name: str = ""
    hsn: str = ""
    qty: float = 0
    unit: str = ""
    rate: float = 0  # excl. GST
    taxable: float = 0
    gst_pct: float = 0
    tax: float = 0


class PurchaseBillHeader(BaseModel):
    supplier: str = Field("", max_length=100)
    supplier_gstin: str = Field("", max_length=15)
    bill_no: str = Field("", max_length=40)
    bill_date: str = Field("", max_length=10)
    igst: bool = False  # inter-state supplier


class PurchaseBill(PurchaseBillHeader):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    source: Literal["po", "scan"] = "po"
    po_no: str = ""
    lines: list[PurchaseBillLine] = []
    taxable: float = 0
    cgst: float = 0
    sgst: float = 0
    igst_amount: float = 0
    total: float = 0
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class PurchaseHsnRow(BaseModel):
    hsn: str
    taxable: float
    tax: float


class PurchaseRegister(BaseModel):
    period: str
    bills: list[PurchaseBill]
    taxable: float
    cgst: float
    sgst: float
    igst: float
    total_itc: float  # input tax credit available (subject to CA verification / GSTR-2B match)
    output_tax: float  # GST collected on sales in the same month
    net_payable: float  # output − input (indicative)
    hsn: list[PurchaseHsnRow]

"""Purchase orders sent to suppliers (usually built from the low-stock list)."""

import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, Field


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class PurchaseLineIn(BaseModel):
    product_id: str
    qty: float = Field(gt=0)
    rate: Optional[float] = Field(None, ge=0)  # None → product's current base cost


class PurchaseOrderCreate(BaseModel):
    supplier: str = Field(min_length=1, max_length=100)
    supplier_phone: str = Field("", max_length=20)
    note: str = Field("", max_length=300)
    lines: list[PurchaseLineIn] = Field(min_length=1)


class PurchaseLine(BaseModel):
    product_id: str
    code: str
    name: str
    unit: str
    qty: float
    rate: float
    amount: float
    received_qty: float = 0


class SupplierBill(BaseModel):
    bill_no: str
    date: str = ""
    amount: float = 0
    received_on: str = ""


class ReceiveLine(BaseModel):
    product_id: str
    qty: float = Field(ge=0)


class ReceiveIn(BaseModel):
    lines: list[ReceiveLine] = []  # empty → receive everything still pending
    supplier_bill_no: str = Field("", max_length=40)
    supplier_bill_date: str = Field("", max_length=10)
    bill_amount: float = Field(0, ge=0)
    supplier_gstin: str = Field("", max_length=15)
    igst: bool = False  # inter-state supplier


class PurchaseOrder(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    po_no: str
    date: str
    supplier: str
    supplier_phone: str = ""
    note: str = ""
    lines: list[PurchaseLine]
    total: float
    status: Literal["sent", "partial", "received", "cancelled"] = "sent"
    received_on: str = ""
    supplier_bills: list[SupplierBill] = []
    created_at: str = Field(default_factory=_now)


class SupplierInfo(BaseModel):
    name: str
    phone: str

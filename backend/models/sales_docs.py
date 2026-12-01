"""Customer profiles (GST details reused on bills/quotations), quotations, assets & catalogs."""

import re
import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

from models.ops import Order, OrderCreate

GSTIN_RE = re.compile(r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _id() -> str:
    return str(uuid.uuid4())


class CustomerProfileIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    phone: str = Field("", max_length=20)
    registered: bool = False  # GST-registered (B2B)
    gstin: str = Field("", max_length=15)
    address: str = Field("", max_length=200)
    discount_category: str = Field("", max_length=40)

    @field_validator("gstin")
    @classmethod
    def _gstin(cls, v: str) -> str:
        v = v.strip().upper()
        if v and not GSTIN_RE.match(v):
            raise ValueError("GSTIN must be 15 characters like 29ABCDE1234F1Z5")
        return v


class CustomerProfile(CustomerProfileIn):
    id: str = Field(default_factory=_id)
    created_at: str = Field(default_factory=_now)


class QuotationCreate(OrderCreate):
    valid_till: str = Field("", max_length=10)


class Quotation(BaseModel):
    id: str = Field(default_factory=_id)
    quote_no: str
    date: str
    status: Literal["open", "converted", "cancelled"] = "open"
    valid_till: str = ""
    request: OrderCreate  # frozen copy of what was quoted
    preview: Order  # priced lines and totals at quotation time
    order_id: str = ""
    order_bill_no: str = ""
    converted_at: str = ""
    created_at: str = Field(default_factory=_now)


class QuoteConvert(BaseModel):
    advance_paid: float = Field(0, ge=0)
    advance_mode: Literal["cash", "upi", "card", "bank"] = "cash"
    allow_loss: bool = False


AssetKind = Literal["asset", "catalog"]


class AssetIn(BaseModel):
    kind: AssetKind = "asset"
    code: str = Field("", max_length=40)
    name: str = Field(min_length=1, max_length=150)
    category: str = Field("", max_length=60)  # e.g. Tool box, Carpet, Fabric sample, Wallpaper catalog
    location: str = Field("", max_length=60)
    related: str = Field("", max_length=300)  # related product / fabric codes (catalogs)
    qty: float = Field(1, ge=0)
    value: float = Field(0, ge=0)  # purchase value (owner)
    note: str = Field("", max_length=300)


class AssetUpdate(BaseModel):
    code: Optional[str] = Field(None, min_length=1, max_length=40)
    name: Optional[str] = Field(None, min_length=1, max_length=150)
    category: Optional[str] = Field(None, max_length=60)
    location: Optional[str] = Field(None, max_length=60)
    related: Optional[str] = Field(None, max_length=300)
    qty: Optional[float] = Field(None, ge=0)
    value: Optional[float] = Field(None, ge=0)
    note: Optional[str] = Field(None, max_length=300)
    status: Optional[Literal["active", "discontinued"]] = None


class Asset(AssetIn):
    id: str = Field(default_factory=_id)
    status: Literal["active", "discontinued"] = "active"
    created_at: str = Field(default_factory=_now)


class AssetBulk(BaseModel):
    items: list[AssetIn] = Field(min_length=1, max_length=2000)


class AssetBulkResult(BaseModel):
    created: int
    codes: list[str]


class LookupResult(BaseModel):
    type: Literal["product", "asset", "catalog"]
    id: str
    code: str
    name: str
    status: str

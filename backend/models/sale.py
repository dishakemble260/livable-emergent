import uuid
from datetime import datetime, timezone
from typing import Optional

from pydantic import BaseModel, Field


class SaleCreate(BaseModel):
    product_id: str
    qty: float = Field(gt=0)
    date: Optional[str] = None  # YYYY-MM-DD; server "today" when omitted
    selling_price: Optional[float] = Field(None, ge=0)  # per unit
    discount_pct: Optional[float] = Field(None, ge=0, le=100)
    note: str = Field("", max_length=200)
    allow_loss: bool = False  # owner/admin confirmed selling below cost


class Sale(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    product_id: str
    product_code: str
    product_name: str
    date: str
    qty: float
    mrp: float
    selling_price: float
    discount_pct: float
    discount_amount: float
    revenue: float
    cost: float
    profit: float
    note: str = ""
    order_id: str = ""  # set when the sale belongs to a customer bill
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

PricingMode = Literal["default", "multiplier", "gst_margin", "fixed"]
Division = Literal["trade", "fabric", "wallpaper", "curtains", "manufacturing"]
Kind = Literal["goods", "raw_material", "finished"]


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class RecipeLine(BaseModel):
    product_id: str
    qty_per_unit: float = Field(gt=0)


class Recipe(BaseModel):
    """Materials (and labour/overhead) needed to make ONE unit of a finished product."""
    materials: list[RecipeLine] = Field(min_length=1)
    labour_per_unit: float = Field(0, ge=0)
    overhead_per_unit: float = Field(0, ge=0)


class ProductInput(BaseModel):
    code: str = Field("", max_length=40)
    item_code: str = Field("", max_length=60)
    name: str = Field(min_length=1, max_length=200)
    in_qty: float = Field(0, ge=0)
    base_cost: float = Field(0, ge=0)
    pricing_mode: PricingMode = "default"
    gst_pct: Optional[float] = Field(None, ge=0, le=40)  # product GST rate (None = category / store default)
    margin_pct: Optional[float] = Field(None, ge=0)  # owner margin % on base cost
    architect_pct: Optional[float] = Field(None, ge=0, le=500)  # architect allocation % on base cost
    max_discount_pct: Optional[float] = Field(None, ge=0, le=100)  # owner's cap on discount (None = up to break-even)
    multiplier: Optional[float] = Field(None, gt=0)
    fixed_mrp: Optional[float] = Field(None, ge=0)
    division: Division = "trade"
    category: str = Field("", max_length=60)
    subcategory: str = Field("", max_length=60)
    location: str = Field("", max_length=60)
    unit: str = Field("pcs", min_length=1, max_length=12)
    kind: Kind = "goods"
    roll_sqft: Optional[float] = Field(None, gt=0)  # wallpaper: sqft covered by one roll
    recipe: Optional[Recipe] = None  # finished products: per-unit bill of materials
    min_stock: Optional[float] = Field(None, ge=0)  # low-stock alert level (None = no alert)
    hsn: str = Field("", max_length=12)  # HSN code printed on GST invoices
    supplier: str = Field("", max_length=100)  # usual supplier (used to group purchase orders)

    @field_validator("code", "item_code", "name")
    @classmethod
    def _strip(cls, v: str) -> str:
        return v.strip()


class ProductUpdate(BaseModel):
    code: Optional[str] = Field(None, min_length=1, max_length=40)
    item_code: Optional[str] = Field(None, max_length=60)
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    in_qty: Optional[float] = Field(None, ge=0)
    base_cost: Optional[float] = Field(None, ge=0)
    pricing_mode: Optional[PricingMode] = None
    gst_pct: Optional[float] = Field(None, ge=0, le=40)
    margin_pct: Optional[float] = Field(None, ge=0)
    architect_pct: Optional[float] = Field(None, ge=0, le=500)
    max_discount_pct: Optional[float] = Field(None, ge=0, le=100)
    multiplier: Optional[float] = Field(None, gt=0)
    fixed_mrp: Optional[float] = Field(None, ge=0)
    division: Optional[Division] = None
    category: Optional[str] = Field(None, max_length=60)
    subcategory: Optional[str] = Field(None, max_length=60)
    location: Optional[str] = Field(None, max_length=60)
    unit: Optional[str] = Field(None, min_length=1, max_length=12)
    kind: Optional[Kind] = None
    roll_sqft: Optional[float] = Field(None, gt=0)
    recipe: Optional[Recipe] = None
    min_stock: Optional[float] = Field(None, ge=0)
    hsn: Optional[str] = Field(None, max_length=12)
    supplier: Optional[str] = Field(None, max_length=100)


class Product(ProductInput):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    archived: bool = False
    created_at: str = Field(default_factory=_now)


class StockRow(Product):
    mrp: float  # final customer price per unit, GST included
    formula_label: str
    gst_rate: float = 0  # effective GST %
    selling_pre_gst: float = 0  # selling price before GST
    gst_amount: float = 0  # GST per unit
    owner_margin_value: float = 0  # owner's share per unit (selling before GST − cost − architect)
    architect_value: float = 0  # architect allocation per unit
    loss_discount_pct: float = 0  # discount % at which the sale hits base cost
    max_discount_allowed: float = 0  # min(owner cap, break-even)
    sold_qty: float
    used_qty: float  # consumed as raw material in production
    closing_qty: float
    investment_value: float
    closing_value: float
    sold_value: float
    cost_of_sold: float
    profit: float
    discount_given: float
    low_stock: bool = False


class BulkBillHeader(BaseModel):
    supplier: str = Field("", max_length=100)
    supplier_gstin: str = Field("", max_length=15)
    bill_no: str = Field("", max_length=40)
    bill_date: str = Field("", max_length=10)
    igst: bool = False


class BulkRequest(BaseModel):
    items: list[ProductInput] = Field(min_length=1)
    bill: Optional[BulkBillHeader] = None  # set when saving a scanned supplier bill → purchase register


class BulkResult(BaseModel):
    created: int
    restocked: int
    codes: list[str]


class NextCodes(BaseModel):
    codes: list[str]


class Summary(BaseModel):
    product_count: int
    total_in_qty: float
    total_sold_qty: float
    closing_qty: float
    investment_value: float
    closing_value: float
    sold_value: float
    cost_of_sold: float
    profit: float
    discount_given: float
    sales_count: int


class OkResult(BaseModel):
    ok: bool

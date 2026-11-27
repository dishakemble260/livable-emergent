from typing import Literal, Optional

from pydantic import BaseModel, Field

FormulaMode = Literal["multiplier", "gst_margin"]


class CategoryDef(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    division: str = Field("trade", max_length=20)
    subcategories: list[str] = []
    margin_pct: Optional[float] = Field(None, ge=0)  # category default owner margin
    architect_pct: Optional[float] = Field(None, ge=0)
    gst_pct: Optional[float] = Field(None, ge=0, le=40)


class DiscountCategory(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    pct: float = Field(0, ge=0, le=100)


DEFAULT_CATEGORIES = [
    CategoryDef(name="Furniture", division="trade", subcategories=["Sofa", "Single seater", "Chairs", "Tables", "Beds"]),
    CategoryDef(name="Fabric", division="fabric", subcategories=["Upholstery fabric", "Curtain fabric"]),
    CategoryDef(name="Wallpaper", division="wallpaper", subcategories=["Rolls", "Custom print"]),
    CategoryDef(name="Curtain hardware", division="curtains", subcategories=["Brackets", "Rods", "Finials"]),
    CategoryDef(name="Curtain tracks", division="curtains", subcategories=["M track", "Ripple track", "Motorised track"]),
    CategoryDef(name="Curtain fabrics", division="curtains", subcategories=["Sheer", "Blackout", "Dimout"]),
    CategoryDef(name="Blinds", division="curtains", subcategories=["Roller", "Zebra", "Roman", "Venetian"]),
    CategoryDef(name="Curtain services", division="curtains", subcategories=["Stitching", "Installation"]),
    CategoryDef(name="Raw materials", division="manufacturing", subcategories=["Plywood", "Hardware", "Veneer", "Foam", "Fabric", "Other materials"]),
]
DEFAULT_DISCOUNTS = [DiscountCategory(name=n, pct=p) for n, p in
                     [("Normal customer", 0), ("Regular client", 5), ("Architect", 10), ("Close relative", 12), ("Family", 15), ("Special case", 0)]]
DEFAULT_UNITS = ["pcs", "mtr", "sqft", "rft", "set", "roll", "kg", "box", "ltr"]
DEFAULT_LOCATIONS = ["Display showroom", "Godown", "Other godown"]


class Settings(BaseModel):
    default_mode: FormulaMode = "gst_margin"
    default_gst_pct: float = Field(18, ge=0, le=100)
    default_margin_pct: float = Field(40, ge=0, le=1000)
    default_multiplier: float = Field(2.0, gt=0, le=100)
    round_mrp: bool = True
    code_prefix: str = Field("PRD-", min_length=1, max_length=12)
    currency: str = Field("₹", min_length=1, max_length=4)
    report_email: str = Field("", max_length=120)  # monthly AI review recipient ("" = in-app only)
    monthly_report_enabled: bool = True
    shop_name: str = Field("Bill2Stock", min_length=1, max_length=80)  # printed on customer bills
    shop_phone: str = Field("", max_length=20)
    shop_address: str = Field("", max_length=200)
    gstin: str = Field("", max_length=15)  # printed on tax invoices
    service_gst_pct: float = Field(18, ge=0, le=100)  # GST on stitching / installation
    service_sac: str = Field("", max_length=12)  # SAC code for services on invoices
    default_architect_pct: float = Field(0, ge=0, le=500)  # architect allocation % on base cost
    code_template: str = Field("{PREFIX}{SERIAL}", min_length=8, max_length=60)  # tokens: {PREFIX} {DIV} {CAT} {MRPBAND} {DISC} {SERIAL}
    serial_digits: int = Field(4, ge=2, le=8)
    categories: list[CategoryDef] = Field(default_factory=lambda: [c.model_copy() for c in DEFAULT_CATEGORIES])
    units: list[str] = Field(default_factory=lambda: list(DEFAULT_UNITS))
    locations: list[str] = Field(default_factory=lambda: list(DEFAULT_LOCATIONS))
    discount_categories: list[DiscountCategory] = Field(default_factory=lambda: [d.model_copy() for d in DEFAULT_DISCOUNTS])
    label_width_mm: float = Field(50, ge=20, le=120)  # barcode label size (TSC printer)
    label_height_mm: float = Field(25, ge=10, le=100)


class Today(BaseModel):
    date: str

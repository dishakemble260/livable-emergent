from typing import Literal

from pydantic import BaseModel, Field

FormulaMode = Literal["multiplier", "gst_margin"]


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


class Today(BaseModel):
    date: str

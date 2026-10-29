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


class Today(BaseModel):
    date: str

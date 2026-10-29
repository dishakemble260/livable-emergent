import re
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field, field_validator

BillModel = Literal["gemini", "openai", "claude"]


def to_num(v: Any) -> Optional[float]:
    """Lenient number parse for LLM / spreadsheet values: strips currency, commas, %."""
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    cleaned = re.sub(r"[^0-9.\-]", "", str(v))
    try:
        return float(cleaned) if cleaned not in ("", "-", ".") else None
    except ValueError:
        return None


class BillExtractRequest(BaseModel):
    image_base64: str = Field(min_length=100)
    model: BillModel = "gemini"


class BillItem(BaseModel):
    item_code: str = ""
    name: str = ""
    qty: float = 0
    base_cost: float = 0
    gst_pct: Optional[float] = None
    bill_mrp: Optional[float] = None

    @field_validator("item_code", "name", mode="before")
    @classmethod
    def _str(cls, v: Any) -> str:
        return "" if v is None else str(v).strip()

    @field_validator("qty", "base_cost", mode="before")
    @classmethod
    def _num(cls, v: Any) -> float:
        return to_num(v) or 0

    @field_validator("gst_pct", "bill_mrp", mode="before")
    @classmethod
    def _opt_num(cls, v: Any) -> Optional[float]:
        return to_num(v)


class BillExtractResult(BaseModel):
    supplier: str = ""
    bill_no: str = ""
    bill_date: str = ""
    items: list[BillItem] = []
    model_used: str = ""

    @field_validator("supplier", "bill_no", "bill_date", mode="before")
    @classmethod
    def _str(cls, v: Any) -> str:
        return "" if v is None else str(v).strip()


class ExcelParseRequest(BaseModel):
    filename: str = Field(min_length=1)
    file_base64: str = Field(min_length=4)


class ExcelParseResult(BaseModel):
    filename: str
    columns: list[str]
    rows: list[dict[str, Any]]
    mapping: dict[str, Optional[str]]

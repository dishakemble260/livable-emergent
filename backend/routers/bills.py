"""Bill photo OCR via vision LLMs (Emergent universal key) + Excel/CSV stock-list parsing."""

import base64
import binascii
import io
import json
import logging
import os
import re
import uuid

import pandas as pd
from emergentintegrations.llm.chat import ImageContent, LlmChat, StreamDone, TextDelta, UserMessage
from fastapi import APIRouter, Depends, HTTPException

from lib.auth import require_perm
from models.bill import BillExtractRequest, BillExtractResult, ExcelParseRequest, ExcelParseResult

router = APIRouter(tags=["bills"], dependencies=[Depends(require_perm("stock_edit"))])
logger = logging.getLogger(__name__)

MODELS = {
    "gemini": ("gemini", "gemini-3-flash-preview"),
    "openai": ("openai", "gpt-5.2"),
    "claude": ("anthropic", "claude-sonnet-4-5-20250929"),
}

SYSTEM = (
    "You are an expert at reading purchase bills and invoices (often Indian GST invoices, "
    "printed or handwritten). You return strictly valid JSON and nothing else."
)

PROMPT = """Extract every product line item from this purchase bill image.
Return ONLY a JSON object (no markdown, no commentary) shaped exactly like:
{"supplier": "", "bill_no": "", "bill_date": "", "items": [
  {"item_code": "", "name": "", "qty": 0, "base_cost": 0, "gst_pct": null, "bill_mrp": null}
]}
Field rules:
- item_code: the item / product / article code or SKU printed for that line (NOT the HSN code). Empty string if none.
- name: the product description as printed.
- qty: quantity purchased (number).
- base_cost: unit purchase rate BEFORE tax. If only a line amount is printed, use amount / qty.
- gst_pct: total GST / tax % for the line if shown (e.g. 5, 12, 18), else null.
- bill_mrp: MRP printed for the item on the bill, else null.
- All numbers are plain numbers: no currency symbols, no thousands separators.
- Skip totals, tax summaries, freight, discounts and round-off rows.
- If the image is not a bill, return {"items": []}."""


def _parse_json(text: str) -> dict:
    cleaned = re.sub(r"^```(?:json)?|```$", "", text.strip(), flags=re.MULTILINE).strip()
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start == -1 or end == -1:
        raise ValueError("no JSON object in model output")
    return json.loads(cleaned[start : end + 1])


@router.post("/bills/extract", response_model=BillExtractResult)
async def extract_bill(body: BillExtractRequest):
    b64 = body.image_base64.split(",", 1)[1] if body.image_base64.startswith("data:") else body.image_base64
    try:
        base64.b64decode(b64[:1024] + "=" * (-len(b64[:1024]) % 4), validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=400, detail="Image is not valid base64")
    provider, model_name = MODELS[body.model]
    chat = LlmChat(
        api_key=os.environ.get("EMERGENT_LLM_KEY", ""),
        session_id=f"bill-{uuid.uuid4()}",
        system_message=SYSTEM,
    ).with_model(provider, model_name)
    text = ""
    try:
        async for ev in chat.stream_message(UserMessage(text=PROMPT, file_contents=[ImageContent(image_base64=b64)])):
            if isinstance(ev, TextDelta):
                text += ev.content
            elif isinstance(ev, StreamDone):
                text = ev.content or text
                break
        data = _parse_json(text)
    except Exception as exc:  # LLM/network/JSON failures all surface as one readable error
        logger.exception("bill extraction failed (%s): %s", model_name, text[:300])
        raise HTTPException(status_code=502, detail=f"Could not read the bill: {exc}")
    result = BillExtractResult(**{k: v for k, v in data.items() if k in ("supplier", "bill_no", "bill_date", "items")})
    result.items = [i for i in result.items if i.name]
    result.model_used = model_name
    return result


SYNONYMS: dict[str, list[str]] = {
    "code": ["code", "product code", "unique code", "sku", "barcode", "item id"],
    "item_code": ["item code", "supplier code", "article", "art no", "style", "model"],
    "name": ["name", "item", "item name", "product", "product name", "description", "particulars"],
    "qty": ["qty", "quantity", "stock", "opening stock", "opening qty", "closing stock", "pcs", "units"],
    "base_cost": ["cost", "base cost", "rate", "purchase price", "purchase rate", "cost price", "unit price", "price"],
    "gst_pct": ["gst", "gst %", "gst%", "tax", "tax %", "vat"],
    "margin_pct": ["margin", "margin %", "markup", "markup %"],
    "multiplier": ["multiplier", "factor"],
    "mrp": ["mrp", "selling price", "sale price", "retail price"],
    "unit": ["unit", "uom", "units of measure"],
    "division": ["division", "department", "type"],
    "category": ["category", "group", "product category"],
    "subcategory": ["subcategory", "sub category", "sub-category"],
    "hsn": ["hsn", "hsn code", "hsn/sac", "sac"],
    "location": ["location", "stock location", "godown", "store"],
    "max_discount_pct": ["max discount", "max discount %", "maximum discount", "discount limit"],
    "supplier": ["supplier", "vendor", "party"],
}


def guess_mapping(columns: list[str]) -> dict[str, str | None]:
    best: dict[str, tuple[int, str]] = {}
    for col in columns:
        n = re.sub(r"\s+", " ", col.lower().replace("_", " ")).strip()
        cand: tuple[int, str] | None = None
        for field, syns in SYNONYMS.items():
            for syn in syns:
                score = 1000 + len(syn) if n == syn else (len(syn) if syn in n else 0)
                if score and (cand is None or score > cand[0]):
                    cand = (score, field)
        if cand and (cand[1] not in best or cand[0] > best[cand[1]][0]):
            best[cand[1]] = (cand[0], col)
    return {f: (best[f][1] if f in best else None) for f in SYNONYMS}


@router.post("/import/parse", response_model=ExcelParseResult)
async def parse_sheet(body: ExcelParseRequest):
    name = body.filename.lower()
    b64 = body.file_base64.split(",", 1)[1] if body.file_base64.startswith("data:") else body.file_base64
    try:
        raw = io.BytesIO(base64.b64decode(b64))
        if name.endswith(".csv"):
            df = pd.read_csv(raw)
        elif name.endswith((".xlsx", ".xlsm")):
            df = pd.read_excel(raw, engine="openpyxl")
        elif name.endswith(".xls"):
            raise HTTPException(status_code=400, detail="Old .xls format: please re-save the file as .xlsx or .csv")
        else:
            raise HTTPException(status_code=400, detail="Upload an .xlsx or .csv file")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not read the file: {exc}")
    df = df.dropna(how="all")
    df = df.loc[:, [not str(c).startswith("Unnamed") or df[c].notna().any() for c in df.columns]]
    df.columns = [str(c).strip() for c in df.columns]
    rows = json.loads(df.head(2000).to_json(orient="records", date_format="iso"))
    columns = list(df.columns)
    return ExcelParseResult(filename=body.filename, columns=columns, rows=rows, mapping=guess_mapping(columns))

"""Price split: base cost (excl. GST) + owner margin + architect allocation = selling price before GST; GST on top.
Mirror of frontend/src/lib/pricing.ts — keep the two in sync."""

import math
from typing import Optional

from models.settings import CategoryDef, Settings


def find_category(s: Settings, name: str) -> Optional[CategoryDef]:
    n = (name or "").strip().lower()
    return next((c for c in s.categories if c.name.lower() == n), None) if n else None


def _pick(*vals):
    return next((v for v in vals if v is not None), 0)


def breakdown(p, s: Settings) -> dict:
    """Per-unit price split for a product (ProductInput-like)."""
    base = p.base_cost or 0
    cat = find_category(s, getattr(p, "category", ""))
    gst = _pick(p.gst_pct, cat.gst_pct if cat else None, s.default_gst_pct)
    mode = p.pricing_mode
    if mode == "default":
        eff, prefix = s.default_mode, "Default · "
        margin = _pick(cat.margin_pct if cat else None, s.default_margin_pct)
        arch = _pick(cat.architect_pct if cat else None, s.default_architect_pct)
        mult = s.default_multiplier
    else:
        eff, prefix = mode, ""
        margin = _pick(p.margin_pct, cat.margin_pct if cat else None, s.default_margin_pct)
        arch = _pick(getattr(p, "architect_pct", None), cat.architect_pct if cat else None, s.default_architect_pct)
        mult = p.multiplier if p.multiplier is not None else s.default_multiplier
    arch_value = base * arch / 100
    if getattr(p, "kind", "goods") == "raw_material":
        pre, label, arch_value = 0.0, "Raw material · no MRP", 0.0
        final = 0.0
    elif eff == "fixed":
        final = p.fixed_mrp or 0
        pre = final / (1 + gst / 100)
        label = f"Fixed price · incl. {gst:g}% GST"
    else:
        if eff == "multiplier":
            pre = base * mult
            label = f"{prefix}Cost × {mult:g} + {gst:g}% GST"
        else:
            pre = base * (1 + (margin + arch) / 100)
            label = f"{prefix}Cost +{margin:g}% margin" + (f" +{arch:g}% architect" if arch else "") + f" · +{gst:g}% GST"
        final = pre * (1 + gst / 100)
        if s.round_mrp:
            final = math.ceil(round(final, 6))
        pre = final / (1 + gst / 100)
    loss_pct = max(0.0, (1 - base / pre) * 100) if pre > 0 else 0.0
    cap = getattr(p, "max_discount_pct", None)
    return {
        "mrp": round(final, 2), "label": label, "gst_rate": gst, "selling_pre_gst": round(pre, 2),
        "gst_amount": round(final - pre, 2), "architect_value": round(arch_value, 2),
        "owner_margin_value": round(pre - base - arch_value, 2), "loss_discount_pct": round(loss_pct, 2),
        "max_discount_allowed": round(min(cap, loss_pct) if cap is not None else loss_pct, 2),
    }


def compute_mrp(p, s: Settings) -> tuple[float, str]:
    b = breakdown(p, s)
    return b["mrp"], b["label"]

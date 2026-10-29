"""MRP formulas. Mirror of frontend/src/lib/pricing.ts — keep the two in sync."""

import math

from models.settings import Settings


def compute_mrp(p, s: Settings) -> tuple[float, str]:
    base = p.base_cost or 0
    mode = p.pricing_mode
    if mode == "fixed":
        return round(p.fixed_mrp or 0, 2), "Fixed MRP"
    if mode == "default":
        eff, gst, margin, mult = s.default_mode, s.default_gst_pct, s.default_margin_pct, s.default_multiplier
        prefix = "Default · "
    else:
        eff = mode
        gst = p.gst_pct if p.gst_pct is not None else s.default_gst_pct
        margin = p.margin_pct if p.margin_pct is not None else s.default_margin_pct
        mult = p.multiplier if p.multiplier is not None else s.default_multiplier
        prefix = ""
    if eff == "multiplier":
        raw = base * mult
        label = f"{prefix}Cost × {mult:g}"
    else:
        raw = base * (1 + gst / 100) * (1 + margin / 100)
        label = f"{prefix}+{gst:g}% GST +{margin:g}% margin"
    if s.round_mrp:
        raw = math.ceil(round(raw, 6))
    return round(raw, 2), label

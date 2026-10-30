// Mirror of backend/lib/pricing.py — keep the two formulas in sync.
import type { PricingMode, Settings } from "./types";

interface Priceable {
  base_cost: number;
  pricing_mode: PricingMode;
  gst_pct: number | null;
  margin_pct: number | null;
  multiplier: number | null;
  fixed_mrp: number | null;
}

const g = (n: number) => String(Number(n.toFixed(4)));

export function computeMrp(p: Priceable, s: Settings): { mrp: number; label: string } {
  const base = p.base_cost || 0;
  if (p.pricing_mode === "fixed") return { mrp: round2(p.fixed_mrp ?? 0), label: "Fixed MRP" };
  let eff = p.pricing_mode;
  let gst = p.gst_pct ?? s.default_gst_pct;
  let margin = p.margin_pct ?? s.default_margin_pct;
  let mult = p.multiplier ?? s.default_multiplier;
  let prefix = "";
  if (p.pricing_mode === "default") {
    eff = s.default_mode;
    gst = s.default_gst_pct;
    margin = s.default_margin_pct;
    mult = s.default_multiplier;
    prefix = "Default · ";
  }
  let raw: number;
  let label: string;
  if (eff === "multiplier") {
    raw = base * mult;
    label = `${prefix}Cost × ${g(mult)}`;
  } else {
    raw = base * (1 + gst / 100) * (1 + margin / 100);
    label = `${prefix}+${g(gst)}% GST +${g(margin)}% margin`;
  }
  if (s.round_mrp) raw = Math.ceil(Number(raw.toFixed(6)));
  return { mrp: round2(raw), label };
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

export const MODE_LABELS: Record<PricingMode, string> = {
  default: "Store default",
  multiplier: "Cost × multiplier",
  gst_margin: "Cost + GST % + margin %",
  fixed: "Fixed MRP",
};

export const DEFAULT_SETTINGS: Settings = {
  default_mode: "gst_margin",
  default_gst_pct: 18,
  default_margin_pct: 40,
  default_multiplier: 2,
  round_mrp: true,
  code_prefix: "PRD-",
  currency: "₹",
  report_email: "",
  monthly_report_enabled: true,
  shop_name: "Bill2Stock",
  shop_phone: "",
  shop_address: "",
  gstin: "",
  service_gst_pct: 18,
  service_sac: "",
};

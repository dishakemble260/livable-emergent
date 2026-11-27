// Mirror of backend/lib/pricing.py — keep the two formulas in sync.
import type { PricingMode, Settings } from "./types";

interface Priceable {
  base_cost: number;
  pricing_mode: PricingMode;
  gst_pct: number | null;
  margin_pct: number | null;
  multiplier: number | null;
  fixed_mrp: number | null;
  architect_pct?: number | null;
  max_discount_pct?: number | null;
  category?: string;
  kind?: string;
}

const g = (n: number) => String(Number(n.toFixed(4)));
const pick = (...v: (number | null | undefined)[]) => v.find((x) => x !== null && x !== undefined) ?? 0;

export interface PriceSplit {
  mrp: number;
  label: string;
  gst_rate: number;
  selling_pre_gst: number;
  gst_amount: number;
  architect_value: number;
  owner_margin_value: number;
  loss_discount_pct: number;
  max_discount_allowed: number;
}

/** Base cost (excl. GST) + owner margin + architect allocation = selling price before GST; GST on top. */
export function priceSplit(p: Priceable, s: Settings): PriceSplit {
  const base = p.base_cost || 0;
  const cat = p.category ? s.categories?.find((c) => c.name.toLowerCase() === p.category!.trim().toLowerCase()) : undefined;
  const gst = pick(p.gst_pct, cat?.gst_pct, s.default_gst_pct);
  const isDefault = p.pricing_mode === "default";
  const eff = isDefault ? s.default_mode : p.pricing_mode;
  const prefix = isDefault ? "Default · " : "";
  const margin = isDefault ? pick(cat?.margin_pct, s.default_margin_pct) : pick(p.margin_pct, cat?.margin_pct, s.default_margin_pct);
  const arch = isDefault ? pick(cat?.architect_pct, s.default_architect_pct) : pick(p.architect_pct, cat?.architect_pct, s.default_architect_pct);
  const mult = isDefault ? s.default_multiplier : (p.multiplier ?? s.default_multiplier);
  let archValue = (base * arch) / 100;
  let pre: number;
  let final: number;
  let label: string;
  if (p.kind === "raw_material") {
    pre = 0; final = 0; archValue = 0; label = "Raw material · no MRP";
  } else if (eff === "fixed") {
    final = p.fixed_mrp ?? 0; pre = final / (1 + gst / 100); label = `Fixed price · incl. ${g(gst)}% GST`;
  } else {
    if (eff === "multiplier") {
      pre = base * mult; label = `${prefix}Cost × ${g(mult)} + ${g(gst)}% GST`;
    } else {
      pre = base * (1 + (margin + arch) / 100);
      label = `${prefix}Cost +${g(margin)}% margin${arch ? ` +${g(arch)}% architect` : ""} · +${g(gst)}% GST`;
    }
    final = pre * (1 + gst / 100);
    if (s.round_mrp) final = Math.ceil(Number(final.toFixed(6)));
    pre = final / (1 + gst / 100);
  }
  const loss = pre > 0 ? Math.max(0, (1 - base / pre) * 100) : 0;
  const cap = p.max_discount_pct;
  return {
    mrp: round2(final), label, gst_rate: gst, selling_pre_gst: round2(pre), gst_amount: round2(final - pre),
    architect_value: round2(archValue), owner_margin_value: round2(pre - base - archValue), loss_discount_pct: round2(loss),
    max_discount_allowed: round2(cap !== null && cap !== undefined ? Math.min(cap, loss) : loss),
  };
}

export function computeMrp(p: Priceable, s: Settings): { mrp: number; label: string } {
  const r = priceSplit(p, s);
  return { mrp: r.mrp, label: r.label };
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

export const MODE_LABELS: Record<PricingMode, string> = {
  default: "Store default",
  multiplier: "Cost × multiplier",
  gst_margin: "Cost + margin % (+ architect), then GST",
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
  default_architect_pct: 0,
  code_template: "{PREFIX}{SERIAL}",
  serial_digits: 4,
  categories: [],
  units: ["pcs", "mtr", "sqft", "rft", "set", "roll", "kg", "box", "ltr"],
  locations: ["Display showroom", "Godown", "Other godown"],
  discount_categories: [],
  label_width_mm: 50,
  label_height_mm: 25,
};

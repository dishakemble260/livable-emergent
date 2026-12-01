import { apiGet } from "./api";
import { DIVISION_UNIT } from "./divisions";
import { parseNum } from "./format";
import type { BillItem, Division, DraftItem, NextCodes, Settings, SheetCell, StockRow } from "./types";

let counter = 0;
const draftKey = () => `d${Date.now().toString(36)}${counter++}`;

export function blankDraft(): DraftItem {
  return {
    key: draftKey(),
    code: "",
    item_code: "",
    name: "",
    in_qty: 1,
    base_cost: 0,
    pricing_mode: "default",
    gst_pct: null,
    margin_pct: null,
    multiplier: null,
    fixed_mrp: null,
    bill_mrp: null,
    division: "trade",
    unit: "pcs",
    kind: "goods",
  };
}

export function draftFromBill(item: BillItem, s: Settings): DraftItem {
  const d: DraftItem = {
    ...blankDraft(),
    item_code: item.item_code,
    name: item.name,
    in_qty: item.qty || 1,
    base_cost: item.base_cost,
    bill_mrp: item.bill_mrp,
  };
  // A bill GST rate that differs from the store default switches the line to its own GST + default margin.
  // GST from the bill is the item's own rate (kept separate from margin); verify it on the review screen.
  if (item.gst_pct !== null && item.gst_pct <= 40) d.gst_pct = item.gst_pct;
  void s;
  return d;
}

export const SHEET_FIELDS: { key: string; label: string }[] = [
  { key: "name", label: "Product name *" },
  { key: "code", label: "Unique code" },
  { key: "item_code", label: "Item / supplier code" },
  { key: "qty", label: "Quantity" },
  { key: "base_cost", label: "Base cost" },
  { key: "gst_pct", label: "GST %" },
  { key: "margin_pct", label: "Margin %" },
  { key: "multiplier", label: "Multiplier" },
  { key: "mrp", label: "MRP (kept as fixed)" },
  { key: "unit", label: "Unit (pcs / mtr / sqft / rft …)" },
  { key: "division", label: "Division" },
  { key: "category", label: "Category" },
  { key: "subcategory", label: "Subcategory" },
  { key: "hsn", label: "HSN" },
  { key: "location", label: "Location" },
  { key: "max_discount_pct", label: "Max discount %" },
  { key: "supplier", label: "Supplier" },
];

const UNIT_ALIASES: Record<string, string> = {
  m: "mtr", mt: "mtr", mtr: "mtr", mtrs: "mtr", meter: "mtr", metre: "mtr", meters: "mtr", metres: "mtr",
  sqft: "sqft", "sq ft": "sqft", "sq.ft": "sqft", "sq. ft": "sqft", sft: "sqft",
  pc: "pcs", pcs: "pcs", nos: "pcs", no: "pcs", piece: "pcs", pieces: "pcs",
  rft: "rft", "running ft": "rft", "running foot": "rft", rf: "rft",
  kg: "kg", kgs: "kg", roll: "roll", rolls: "roll", set: "set", sets: "set", ltr: "ltr", box: "box",
};

function normUnit(v: string): string {
  const k = v.trim().toLowerCase();
  return UNIT_ALIASES[k] ?? (k || "");
}

function normDivision(v: string): Division | null {
  const k = v.trim().toLowerCase();
  if (k.startsWith("fab")) return "fabric";
  if (k.startsWith("wall")) return "wallpaper";
  if (k.startsWith("manu") || k.startsWith("raw")) return "manufacturing";
  if (k.startsWith("curt") || k.startsWith("blind")) return "curtains";
  if (k.startsWith("trad")) return "trade";
  return null;
}

export function draftFromSheet(
  row: Record<string, SheetCell>,
  mapping: Record<string, string | null>,
  s: Settings,
  fallbackDivision: Division = "trade",
): DraftItem | null {
  const get = (f: string): SheetCell => {
    const col = mapping[f];
    return col ? (row[col] ?? null) : null;
  };
  const str = (f: string) => {
    const v = get(f);
    return v === null ? "" : String(v).trim();
  };
  const name = str("name");
  if (!name) return null;
  const d: DraftItem = {
    ...blankDraft(),
    code: str("code"),
    item_code: str("item_code"),
    name,
    in_qty: Math.max(0, parseNum(get("qty")) ?? 0),
    base_cost: Math.max(0, parseNum(get("base_cost")) ?? 0),
  };
  d.division = normDivision(str("division")) ?? fallbackDivision;
  d.unit = normUnit(str("unit")) || DIVISION_UNIT[d.division];
  d.kind = d.division === "manufacturing" ? "raw_material" : "goods";
  d.category = str("category");
  d.subcategory = str("subcategory");
  d.hsn = str("hsn").slice(0, 12);
  d.location = str("location");
  d.supplier = str("supplier");
  const maxd = parseNum(get("max_discount_pct"));
  if (maxd !== null && maxd >= 0 && maxd <= 100) d.max_discount_pct = maxd;
  const mrp = parseNum(get("mrp"));
  const mult = parseNum(get("multiplier"));
  const gst = parseNum(get("gst_pct"));
  const margin = parseNum(get("margin_pct"));
  if (mrp !== null && mrp > 0) {
    d.pricing_mode = "fixed";
    d.fixed_mrp = mrp;
    d.bill_mrp = mrp;
  } else if (mult !== null && mult > 0) {
    d.pricing_mode = "multiplier";
    d.multiplier = mult;
  } else if (margin !== null) {
    d.pricing_mode = "gst_margin";
    d.margin_pct = margin;
  }
  if (gst !== null && gst >= 0 && gst <= 40) d.gst_pct = gst;
  void s;
  return d;
}

/** Re-use the code of a matching existing product (restock); give everything else the next free codes. */
export async function assignCodes(drafts: DraftItem[], products: StockRow[]): Promise<DraftItem[]> {
  const byItem = new Map(products.filter((p) => p.item_code).map((p) => [p.item_code.toLowerCase(), p.code]));
  const byName = new Map(products.map((p) => [p.name.toLowerCase(), p.code]));
  const matched = drafts.map((d) => {
    if (d.code) return d;
    const code = (d.item_code && byItem.get(d.item_code.toLowerCase())) || byName.get(d.name.toLowerCase());
    return code ? { ...d, code } : d;
  });
  const need = matched.filter((d) => !d.code).length;
  if (!need) return matched;
  const { codes } = await apiGet<NextCodes>(`/products/next-codes?count=${need}`);
  let i = 0;
  return matched.map((d) => (d.code ? d : { ...d, code: codes[i++] ?? "" }));
}

import type { Division, Kind } from "./types";

export const DIVISIONS: Division[] = ["trade", "fabric", "wallpaper", "curtains", "manufacturing"];

export const DIVISION_LABELS: Record<Division, string> = {
  trade: "Trade",
  fabric: "Fabric",
  wallpaper: "Wallpaper",
  curtains: "Curtains",
  manufacturing: "Manufacturing",
};

export const DIVISION_UNIT: Record<Division, string> = {
  trade: "pcs",
  fabric: "mtr",
  wallpaper: "sqft",
  curtains: "mtr",
  manufacturing: "pcs",
};

export const DIVISION_TONE: Record<Division, string> = {
  trade: "border-sky-500/40 text-sky-300",
  fabric: "border-fuchsia-500/40 text-fuchsia-300",
  wallpaper: "border-amber-500/40 text-amber-300",
  curtains: "border-rose-500/40 text-rose-300",
  manufacturing: "border-emerald-500/40 text-emerald-300",
};

export const KIND_LABELS: Record<Kind, string> = {
  goods: "Goods for sale",
  raw_material: "Raw material",
  finished: "Finished product",
};

export const UNITS = ["pcs", "mtr", "sqft", "rft", "set", "roll", "kg", "box", "ltr"];

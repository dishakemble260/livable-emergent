import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Calculator, FilePlus2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NumInput } from "@/components/NumInput";
import { money, qty } from "@/lib/format";
import { useProducts, useSettings } from "@/lib/queries";
import type { OrderPrefill } from "@/lib/types";
import { cn } from "@/lib/utils";

let k = 0;
const wall = () => ({ key: `w${k++}`, width: null as number | null, height: null as number | null, count: 1 as number | null });

export default function WallpaperCalc() {
  const navigate = useNavigate();
  const { settings } = useSettings();
  const products = useProducts();
  const papers = (products.data && !products.isError ? products.data : []).filter((p) => p.division === "wallpaper");
  const [walls, setWalls] = useState([wall()]);
  const [openings, setOpenings] = useState<number | null>(0);
  const [wastage, setWastage] = useState<number | null>(10);
  const [productId, setProductId] = useState("");
  const [rollOverride, setRollOverride] = useState<number | null>(null);
  const [chargeBy, setChargeBy] = useState<"sqft" | "rolls">("sqft");
  const [installRate, setInstallRate] = useState<number | null>(0);
  const [discount, setDiscount] = useState<number | null>(0);
  const m = (n: number) => money(n, settings.currency);

  const paper = papers.find((p) => p.id === productId);
  const rollSqft = rollOverride ?? paper?.roll_sqft ?? null;
  const wallArea = walls.reduce((a, w) => a + (w.width ?? 0) * (w.height ?? 0) * (w.count ?? 0), 0);
  const netArea = Math.max(0, wallArea - (openings ?? 0));
  const needed = Math.ceil(netArea * (1 + (wastage ?? 0) / 100));
  const rolls = rollSqft ? Math.ceil(needed / rollSqft) : null;
  const sellQty = chargeBy === "rolls" && rolls && rollSqft ? rolls * rollSqft : needed;
  const paperGross = (paper?.mrp ?? 0) * sellQty;
  const paperAmount = paperGross * (1 - (discount ?? 0) / 100);
  const installAmount = netArea * (installRate ?? 0);
  const short = paper ? sellQty > paper.closing_qty : false;

  const toBill = () => {
    const state: OrderPrefill = {
      goods: paper ? [{ product_id: paper.id, qty: sellQty, discount_pct: discount ?? 0 }] : [],
      services: installRate ? [{ division: "wallpaper", service_type: "Installation", qty: Math.ceil(netArea), unit: "sqft", rate: installRate, discount_pct: 0, labour_cost: 0, note: "" }] : [],
      note: `Walls ${qty(wallArea)} sqft − openings ${qty(openings ?? 0)} sqft, +${wastage ?? 0}% wastage${rolls ? ` · ${rolls} rolls` : ""}`,
    };
    navigate("/orders/new", { state });
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Wallpaper · estimate</p>
        <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Room calculator</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Enter wall sizes in feet. Get sqft and rolls needed, wallpaper price and installation charge, then turn it into a bill.</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5 rounded-xl border border-border bg-card p-5">
          <div className="space-y-2">
            <Label>Walls (feet)</Label>
            {walls.map((w, i) => (
              <div key={w.key} className="flex flex-wrap items-center gap-2" data-testid={`calc-wall-row-${i}`}>
                <NumInput value={w.width} onChange={(v) => setWalls((ws) => ws.map((x) => (x.key === w.key ? { ...x, width: v } : x)))} placeholder="Width" className="w-[100px]" aria-label="Width in feet" data-testid={`calc-wall-width-${i}`} />
                <span className="text-muted-foreground">×</span>
                <NumInput value={w.height} onChange={(v) => setWalls((ws) => ws.map((x) => (x.key === w.key ? { ...x, height: v } : x)))} placeholder="Height" className="w-[100px]" aria-label="Height in feet" data-testid={`calc-wall-height-${i}`} />
                <span className="text-muted-foreground">×</span>
                <NumInput value={w.count} onChange={(v) => setWalls((ws) => ws.map((x) => (x.key === w.key ? { ...x, count: v } : x)))} className="w-[70px]" aria-label="Number of walls" data-testid={`calc-wall-count-${i}`} />
                <span className="text-xs text-muted-foreground">walls = {qty((w.width ?? 0) * (w.height ?? 0) * (w.count ?? 0))} sqft</span>
                <Button type="button" size="icon-sm" variant="ghost" onClick={() => setWalls((ws) => (ws.length > 1 ? ws.filter((x) => x.key !== w.key) : ws))} data-testid={`calc-wall-remove-${i}`}><X className="size-4" /></Button>
              </div>
            ))}
            <Button type="button" size="sm" variant="outline" onClick={() => setWalls((ws) => [...ws, wall()])} data-testid="calc-add-wall-button"><Plus className="size-4" /> Add wall</Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="wc-open">Doors & windows to skip (sqft)</Label>
              <NumInput id="wc-open" value={openings} onChange={setOpenings} data-testid="calc-openings-input" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wc-waste">Wastage %</Label>
              <NumInput id="wc-waste" value={wastage} onChange={setWastage} data-testid="calc-wastage-input" />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Wallpaper</Label>
              <Select value={productId} onValueChange={(v: string) => { setProductId(v); setRollOverride(null); }}>
                <SelectTrigger className="w-full" data-testid="calc-product-select">
                  <SelectValue>{(v) => { const p = papers.find((x) => x.id === v); return p ? `${p.code} · ${p.name}` : "Choose wallpaper…"; }}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {papers.map((p) => (
                    <SelectItem key={p.id} value={p.id} data-testid={`calc-product-${p.code}`}>
                      {p.code} · {p.name} — {m(p.mrp)}/sqft ({qty(p.closing_qty)} sqft left{p.roll_sqft ? `, ${p.roll_sqft} sqft/roll` : ""})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wc-roll">One roll covers (sqft)</Label>
              <NumInput id="wc-roll" value={rollSqft} onChange={setRollOverride} placeholder="Not set" data-testid="calc-roll-input" />
            </div>
            <div className="space-y-1.5">
              <Label>Charge wallpaper by</Label>
              <div className="flex rounded-lg border border-border p-1" data-testid="calc-charge-toggle">
                {(["sqft", "rolls"] as const).map((c) => (
                  <button key={c} type="button" disabled={c === "rolls" && !rollSqft} onClick={() => setChargeBy(c)} aria-pressed={chargeBy === c} className={cn("flex-1 rounded-md px-3 py-1.5 text-sm transition-colors duration-150 disabled:opacity-40", chargeBy === c ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")} data-testid={`calc-charge-${c}`}>
                    {c === "sqft" ? "Exact sqft" : "Full rolls"}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wc-disc">Wallpaper discount %</Label>
              <NumInput id="wc-disc" value={discount} onChange={setDiscount} data-testid="calc-discount-input" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wc-inst">Installation rate per sqft</Label>
              <NumInput id="wc-inst" value={installRate} onChange={setInstallRate} data-testid="calc-install-rate-input" />
            </div>
          </div>
        </div>

        <div className="h-fit space-y-4 rounded-xl border border-amber-500/25 bg-[#2A1805]/60 p-5" data-testid="calc-result">
          <div className="flex items-center gap-2"><Calculator className="size-4 text-amber-300" /><h2 className="font-heading text-lg font-semibold">Estimate</h2></div>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-muted-foreground">Wall area</dt><dd className="font-mono">{qty(wallArea)} sqft</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">After openings</dt><dd className="font-mono" data-testid="calc-net-area">{qty(netArea)} sqft</dd></div>
            <div className="flex justify-between font-medium"><dt>Wallpaper needed</dt><dd className="font-mono" data-testid="calc-needed-sqft">{qty(needed)} sqft</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Rolls</dt><dd className="font-mono" data-testid="calc-rolls">{rolls !== null ? `${rolls} rolls` : "set roll size"}</dd></div>
            <div className="flex justify-between border-t border-border pt-2"><dt className="text-muted-foreground">Billed wallpaper</dt><dd className="font-mono">{qty(sellQty)} sqft</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Wallpaper price</dt><dd className="font-mono" data-testid="calc-paper-amount">{m(paperAmount)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Installation ({qty(netArea)} sqft)</dt><dd className="font-mono" data-testid="calc-install-amount">{m(installAmount)}</dd></div>
            <div className="flex justify-between border-t border-border pt-2 text-base font-semibold"><dt>Total</dt><dd className="font-mono text-amber-300" data-testid="calc-total">{m(paperAmount + installAmount)}</dd></div>
          </dl>
          {short && <p className="text-xs text-red-400" data-testid="calc-short-warning">Only {qty(paper?.closing_qty ?? 0)} sqft in stock.</p>}
          <Button className="w-full" disabled={!netArea || (!paper && !installRate) || short} onClick={toBill} data-testid="calc-create-bill-button">
            <FilePlus2 className="size-4" /> Create bill
          </Button>
        </div>
      </div>
    </div>
  );
}

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NumInput } from "@/components/NumInput";
import { PricingFields } from "@/components/PricingFields";
import { apiPatch, apiPost } from "@/lib/api";
import { DIVISION_LABELS, DIVISION_UNIT, DIVISIONS, KIND_LABELS, UNITS } from "@/lib/divisions";
import { errorMessage, money } from "@/lib/format";
import { priceSplit } from "@/lib/pricing";
import { PriceSplitPanel } from "@/components/PriceSplitPanel";
import { invalidateStock } from "@/lib/queries";
import type { Division, Kind, ProductInput, Settings, StockRow } from "@/lib/types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: StockRow | null; // null = create
  settings: Settings;
  defaults?: Partial<ProductInput>; // prefill for create (e.g. a raw material in Manufacturing)
}

export function ProductDialog({ open, onOpenChange, product, settings, defaults }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl" data-testid="product-dialog">
        {open && (
          <ProductForm key={product?.id ?? "new"} product={product} defaults={defaults} settings={settings} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function toInput(p: StockRow | null, defaults?: Partial<ProductInput>): ProductInput {
  return {
    code: p?.code ?? "",
    item_code: p?.item_code ?? "",
    name: p?.name ?? "",
    in_qty: p?.in_qty ?? 0,
    base_cost: p?.base_cost ?? 0,
    pricing_mode: p?.pricing_mode ?? "default",
    gst_pct: p?.gst_pct ?? null,
    margin_pct: p?.margin_pct ?? null,
    multiplier: p?.multiplier ?? null,
    fixed_mrp: p?.fixed_mrp ?? null,
    division: p?.division ?? "trade",
    unit: p?.unit ?? "pcs",
    kind: p?.kind ?? "goods",
    roll_sqft: p?.roll_sqft ?? null,
    min_stock: p?.min_stock ?? null,
    hsn: p?.hsn ?? "",
    supplier: p?.supplier ?? "",
    architect_pct: p?.architect_pct ?? null,
    max_discount_pct: p?.max_discount_pct ?? null,
    category: p?.category ?? "",
    subcategory: p?.subcategory ?? "",
    location: p?.location ?? "",
    ...(p ? {} : defaults),
  };
}

function ProductForm({ product, defaults, settings, onDone }: { product: StockRow | null; defaults?: Partial<ProductInput>; settings: Settings; onDone: () => void }) {
  const [form, setForm] = useState<ProductInput>(() => toInput(product, defaults));
  const set = (patch: Partial<ProductInput>) => setForm((f) => ({ ...f, ...patch }));
  const split = priceSplit(form, settings);
  const cats = (settings.categories ?? []).filter((c) => c.division === form.division || !form.division);
  const subs = (settings.categories ?? []).find((c) => c.name === form.category)?.subcategories ?? [];

  const save = useMutation({
    mutationFn: () =>
      product ? apiPatch<StockRow>(`/products/${product.id}`, form) : apiPost<StockRow>("/products", form),
    onSuccess: async (row) => {
      toast.success(product ? `Updated ${row.code}` : `Added ${row.code}`);
      await invalidateStock();
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return void toast.error("Product name is required");
    if (product && !form.code.trim()) return void toast.error("Code cannot be empty");
    save.mutate();
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <DialogHeader>
        <DialogTitle className="font-heading text-xl">{product ? `Edit ${product.code}` : "Add product"}</DialogTitle>
        <DialogDescription>
          Pick how the MRP is worked out — store default, your own formula, or a fixed MRP.
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="pf-code">Code (unique · barcode)</Label>
          <Input
            id="pf-code"
            value={form.code}
            onChange={(e) => set({ code: e.target.value })}
            placeholder={product ? "" : `Auto (e.g. ${settings.code_prefix}${"1".padStart(settings.serial_digits ?? 4, "0")})`}
            className="font-mono"
            data-testid="product-code-input"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pf-item">Supplier / catalog item code</Label>
          <Input id="pf-item" value={form.item_code} onChange={(e) => set({ item_code: e.target.value })} className="font-mono" data-testid="product-itemcode-input" />
        </div>
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="pf-name">Product name</Label>
          <Input id="pf-name" value={form.name} onChange={(e) => set({ name: e.target.value })} data-testid="product-name-input" />
        </div>
        <div className="space-y-1.5">
          <Label>Division</Label>
          <Select
            value={form.division}
            onValueChange={(v: string) => {
              const dv = v as Division;
              set({ division: dv, unit: product ? form.unit : DIVISION_UNIT[dv], kind: dv === "manufacturing" ? (form.kind === "goods" ? "raw_material" : form.kind) : "goods" });
            }}
          >
            <SelectTrigger className="w-full" data-testid="product-division-select">
              <SelectValue>{(v) => DIVISION_LABELS[v as Division]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {DIVISIONS.map((d) => (
                <SelectItem key={d} value={d} data-testid={`product-division-${d}`}>{DIVISION_LABELS[d]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Unit</Label>
          <Select value={form.unit} onValueChange={(v: string) => set({ unit: v })}>
            <SelectTrigger className="w-full" data-testid="product-unit-select">
              <SelectValue>{(v) => String(v)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {Array.from(new Set([...(settings.units?.length ? settings.units : UNITS), form.unit])).map((u) => (
                <SelectItem key={u} value={u} data-testid={`product-unit-${u}`}>{u}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {form.division === "manufacturing" && (
          <div className="col-span-2 space-y-1.5">
            <Label>Item type</Label>
            <Select value={form.kind} onValueChange={(v: string) => set({ kind: v as Kind })}>
              <SelectTrigger className="w-full" data-testid="product-kind-select">
                <SelectValue>{(v) => KIND_LABELS[v as Kind]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {(["raw_material", "finished", "goods"] as Kind[]).map((k) => (
                  <SelectItem key={k} value={k} data-testid={`product-kind-${k}`}>{KIND_LABELS[k]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {form.kind === "finished" && (
              <p className="text-xs text-muted-foreground">Stock and base cost are filled in automatically by production batches.</p>
            )}
          </div>
        )}
        {form.division === "wallpaper" && (
          <div className="col-span-2 space-y-1.5">
            <Label htmlFor="pf-roll">One roll covers (sqft) — optional</Label>
            <NumInput id="pf-roll" value={form.roll_sqft ?? null} onChange={(v) => set({ roll_sqft: v })} placeholder="e.g. 57 — leave empty if you sell only by sqft" data-testid="product-roll-input" />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="pf-cat">Category</Label>
          <Input id="pf-cat" list="pf-cat-list" value={form.category ?? ""} onChange={(e) => set({ category: e.target.value })} placeholder="Pick or type a new one" data-testid="product-category-input" />
          <datalist id="pf-cat-list">{cats.map((c) => <option key={c.name} value={c.name} />)}</datalist>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pf-sub">Subcategory</Label>
          <Input id="pf-sub" list="pf-sub-list" value={form.subcategory ?? ""} onChange={(e) => set({ subcategory: e.target.value })} data-testid="product-subcategory-input" />
          <datalist id="pf-sub-list">{subs.map((c) => <option key={c} value={c} />)}</datalist>
        </div>
        <div className="space-y-1.5">
          <Label>Stock location</Label>
          <Select value={form.location || "__none"} onValueChange={(v: string) => set({ location: v === "__none" ? "" : v })}>
            <SelectTrigger className="w-full" data-testid="product-location-select"><SelectValue>{(v) => (v === "__none" ? "Not set" : String(v))}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="__none">Not set</SelectItem>
              {Array.from(new Set([...(settings.locations ?? []), ...(form.location ? [form.location] : [])])).map((l) => <SelectItem key={l} value={l} data-testid={`product-location-${l}`}>{l}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pf-gst">GST rate % (this item)</Label>
          <NumInput id="pf-gst" value={form.gst_pct ?? null} onChange={(v) => set({ gst_pct: v })} placeholder={`Default ${settings.default_gst_pct}%`} data-testid="product-gst-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pf-min">Low-stock alert at ({form.unit})</Label>
          <NumInput id="pf-min" value={form.min_stock ?? null} onChange={(v) => set({ min_stock: v })} placeholder="No alert" data-testid="product-min-stock-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pf-hsn">HSN code (tax invoice)</Label>
          <Input id="pf-hsn" value={form.hsn ?? ""} onChange={(e) => set({ hsn: e.target.value })} className="font-mono" data-testid="product-hsn-input" />
        </div>
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="pf-supplier">Usual supplier (for purchase orders)</Label>
          <Input id="pf-supplier" value={form.supplier ?? ""} onChange={(e) => set({ supplier: e.target.value })} placeholder="e.g. Shree Ganesh Textiles" data-testid="product-supplier-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pf-qty">Stock in ({form.unit})</Label>
          <NumInput id="pf-qty" value={form.in_qty} onChange={(v) => set({ in_qty: v ?? 0 })} data-testid="product-qty-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pf-cost">Base cost / {form.unit} (excl. GST)</Label>
          <NumInput id="pf-cost" value={form.base_cost} onChange={(v) => set({ base_cost: v ?? 0 })} data-testid="product-cost-input" />
        </div>
      </div>
      <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-4">
        <Label>Pricing method</Label>
        <PricingFields value={form} onChange={set} settings={settings} testid="product-pricing" hideGst />
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="pf-arch" className="text-xs">Architect allocation % (on cost)</Label>
            <NumInput id="pf-arch" value={form.architect_pct ?? null} onChange={(v) => set({ architect_pct: v })} placeholder={`Default ${settings.default_architect_pct ?? 0}%`} data-testid="product-architect-input" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pf-maxd" className="text-xs">Maximum discount allowed %</Label>
            <NumInput id="pf-maxd" value={form.max_discount_pct ?? null} onChange={(v) => set({ max_discount_pct: v })} placeholder="Up to break-even" data-testid="product-max-discount-input" />
          </div>
        </div>
        <div className="flex items-baseline justify-between border-t border-border pt-3">
          <span className="text-xs text-muted-foreground" data-testid="product-formula-label">{split.label}</span>
          <span className="font-mono text-2xl font-medium tabular-nums" data-testid="product-mrp-preview">
            {money(split.mrp, settings.currency)}
          </span>
        </div>
        <PriceSplitPanel split={split} baseCost={form.base_cost} currency={settings.currency} testid="product-price-split" />
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone} data-testid="product-cancel-button">Cancel</Button>
        <Button type="submit" disabled={save.isPending} data-testid="product-save-button">
          {save.isPending ? "Saving…" : product ? "Save changes" : "Add product"}
        </Button>
      </DialogFooter>
    </form>
  );
}

import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Save, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NumInput } from "@/components/NumInput";
import { PricingFields } from "@/components/PricingFields";
import { apiPost } from "@/lib/api";
import { blankDraft } from "@/lib/drafts";
import { DIVISION_LABELS, DIVISION_UNIT, DIVISIONS, UNITS } from "@/lib/divisions";
import { errorMessage, money, qty } from "@/lib/format";
import { computeMrp, MODE_LABELS } from "@/lib/pricing";
import { invalidateStock } from "@/lib/queries";
import type { BulkResult, Division, DraftItem, PricingMode, ProductInput, Settings, StockRow , BulkBillHeader } from "@/lib/types";

interface Props {
  rows: DraftItem[];
  onRowsChange: (rows: DraftItem[]) => void;
  settings: Settings;
  products: StockRow[];
  onSaved: (r: BulkResult) => void;
  bill?: BulkBillHeader; // scanned supplier bill → purchase register
}

const toInput = (r: DraftItem): ProductInput => ({
  code: r.code.trim(),
  item_code: r.item_code,
  name: r.name.trim(),
  in_qty: r.in_qty,
  base_cost: r.base_cost,
  pricing_mode: r.pricing_mode,
  gst_pct: r.gst_pct,
  margin_pct: r.margin_pct,
  multiplier: r.multiplier,
  fixed_mrp: r.fixed_mrp,
  division: r.division,
  unit: r.unit.trim() || "pcs",
  kind: r.kind,
});

const BULK_MODES = Object.keys(MODE_LABELS) as PricingMode[];

export function ReviewItemsTable({ rows, onRowsChange, settings, products, onSaved, bill }: Props) {
  const byCode = useMemo(() => new Map(products.map((p) => [p.code.toLowerCase(), p])), [products]);
  const [bulkMode, setBulkMode] = useState<PricingMode>("default");
  const [bulkVal, setBulkVal] = useState<number | null>(null);
  const cur = settings.currency;
  const showBillMrp = rows.some((r) => r.bill_mrp !== null);

  const update = (key: string, patch: Partial<DraftItem>) =>
    onRowsChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const priceOf = (r: DraftItem) => {
    const existing = byCode.get(r.code.trim().toLowerCase());
    return existing
      ? computeMrp({ ...existing, base_cost: r.base_cost > 0 ? r.base_cost : existing.base_cost }, settings)
      : computeMrp(r, settings);
  };

  const applyAll = () => {
    onRowsChange(
      rows.map((r) => {
        if (byCode.has(r.code.trim().toLowerCase())) return r;
        switch (bulkMode) {
          case "default":
            return { ...r, pricing_mode: "default" };
          case "multiplier":
            return { ...r, pricing_mode: "multiplier", multiplier: bulkVal ?? settings.default_multiplier };
          case "gst_margin":
            return {
              ...r,
              pricing_mode: "gst_margin",
              gst_pct: r.gst_pct ?? settings.default_gst_pct,
              margin_pct: bulkVal ?? settings.default_margin_pct,
            };
          case "fixed":
            return { ...r, pricing_mode: "fixed", fixed_mrp: r.bill_mrp ?? computeMrp(r, settings).mrp };
        }
      }),
    );
    toast.success("Pricing applied to all new items");
  };

  const save = useMutation({
    mutationFn: (items: ProductInput[]) => apiPost<BulkResult>("/products/bulk", { items, bill: bill?.bill_no ? bill : null }),
    onSuccess: async (r) => {
      toast.success(`Saved to stock: ${r.created} new, ${r.restocked} restocked`);
      await invalidateStock();
      onSaved(r);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const onSave = () => {
    if (!rows.length) return void toast.error("Nothing to save");
    if (rows.some((r) => !r.name.trim())) return void toast.error("Every row needs a product name");
    const codes = rows.map((r) => r.code.trim().toLowerCase()).filter(Boolean);
    const dup = codes.find((c, i) => codes.indexOf(c) !== i);
    if (dup) return void toast.error(`Code ${dup.toUpperCase()} is used twice — make each code unique`);
    save.mutate(rows.map(toInput));
  };

  const totalQty = rows.reduce((a, r) => a + r.in_qty, 0);
  const totalCost = rows.reduce((a, r) => a + r.in_qty * r.base_cost, 0);
  const totalMrp = rows.reduce((a, r) => a + r.in_qty * priceOf(r).mrp, 0);

  return (
    <div className="space-y-3" data-testid="review-table-wrapper">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 p-3">
        <span className="text-sm font-medium">Division for all items:</span>
        <Select
          value={rows[0]?.division ?? "trade"}
          onValueChange={(v: string) => {
            const dv = v as Division;
            onRowsChange(rows.map((r) => ({ ...r, division: dv, unit: DIVISION_UNIT[dv], kind: dv === "manufacturing" ? "raw_material" : "goods" })));
          }}
        >
          <SelectTrigger size="sm" className="w-[170px]" data-testid="bulk-division-select">
            <SelectValue>{(v) => DIVISION_LABELS[v as Division]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {DIVISIONS.map((d) => (
              <SelectItem key={d} value={d} data-testid={`bulk-division-${d}`}>{DIVISION_LABELS[d]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-xs text-muted-foreground">
          sets unit to pcs / mtr / sqft — Manufacturing items come in as raw materials
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 p-3">
        <span className="text-sm font-medium">Apply to all new items:</span>
        <Select value={bulkMode} onValueChange={(v: string) => setBulkMode(v as PricingMode)}>
          <SelectTrigger size="sm" className="w-[190px]" data-testid="bulk-mode-select">
            <SelectValue>{(v) => MODE_LABELS[v as PricingMode]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {BULK_MODES.map((m) => (
              <SelectItem key={m} value={m} data-testid={`bulk-mode-${m}`}>{MODE_LABELS[m]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {(bulkMode === "multiplier" || bulkMode === "gst_margin") && (
          <NumInput
            value={bulkVal}
            onChange={setBulkVal}
            placeholder={bulkMode === "multiplier" ? `× ${settings.default_multiplier}` : `Margin ${settings.default_margin_pct}%`}
            className="h-8 w-[130px] text-xs"
            data-testid="bulk-value-input"
          />
        )}
        {bulkMode === "fixed" && <span className="text-xs text-muted-foreground">uses bill MRP where printed</span>}
        <Button size="sm" variant="secondary" onClick={applyAll} data-testid="bulk-apply-button">Apply</Button>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table data-testid="review-table">
          <TableHeader>
            <TableRow className="bg-muted/60 hover:bg-muted/60">
              <TableHead className="w-8">#</TableHead>
              <TableHead>Unique code</TableHead>
              <TableHead>Item code</TableHead>
              <TableHead className="min-w-[220px]">Product name</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead>Unit</TableHead>
              <TableHead className="text-right">Base cost</TableHead>
              <TableHead>MRP formula</TableHead>
              <TableHead className="text-right">MRP</TableHead>
              {showBillMrp && <TableHead className="text-right">Bill MRP</TableHead>}
              <TableHead className="text-right">Line cost</TableHead>
              <TableHead className="w-8" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r, i) => {
              const existing = byCode.get(r.code.trim().toLowerCase());
              const { mrp, label } = priceOf(r);
              const t = `review-row-${i}`;
              return (
                <TableRow key={r.key} className="even:bg-muted/30" data-testid={t}>
                  <TableCell className="font-mono text-xs text-muted-foreground">{i + 1}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1.5">
                      <Input value={r.code} onChange={(e) => update(r.key, { code: e.target.value })} className="h-8 w-[108px] font-mono text-xs" data-testid={`${t}-code-input`} />
                      {existing ? (
                        <Badge className="bg-sky-900 text-sky-200" data-testid={`${t}-restock-badge`}>Restock</Badge>
                      ) : (
                        <Badge className="bg-emerald-900 text-emerald-200" data-testid={`${t}-new-badge`}>New</Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Input value={r.item_code} onChange={(e) => update(r.key, { item_code: e.target.value })} className="h-8 w-[100px] font-mono text-xs" data-testid={`${t}-itemcode-input`} />
                  </TableCell>
                  <TableCell>
                    <Input value={r.name} onChange={(e) => update(r.key, { name: e.target.value })} className="h-8 text-sm" data-testid={`${t}-name-input`} />
                  </TableCell>
                  <TableCell className="text-right">
                    <NumInput value={r.in_qty} onChange={(v) => update(r.key, { in_qty: v ?? 0 })} className="ml-auto h-8 w-[72px] text-right text-xs" data-testid={`${t}-qty-input`} />
                  </TableCell>
                  <TableCell>
                    <Input value={r.unit} onChange={(e) => update(r.key, { unit: e.target.value })} list="unit-options" className="h-8 w-[64px] font-mono text-xs" data-testid={`${t}-unit-input`} />
                  </TableCell>
                  <TableCell className="text-right">
                    <NumInput value={r.base_cost} onChange={(v) => update(r.key, { base_cost: v ?? 0 })} className="ml-auto h-8 w-[90px] text-right text-xs" data-testid={`${t}-cost-input`} />
                  </TableCell>
                  <TableCell>
                    {existing ? (
                      <span className="text-xs text-muted-foreground" data-testid={`${t}-existing-formula`}>
                        Adds {qty(r.in_qty)} to existing · {existing.formula_label}
                      </span>
                    ) : (
                      <PricingFields value={r} onChange={(p) => update(r.key, p)} settings={settings} testid={t} compact />
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="font-mono text-sm font-medium tabular-nums" data-testid={`${t}-mrp`}>{money(mrp, cur)}</div>
                    <div className="max-w-[160px] truncate text-[10px] text-muted-foreground" title={label}>{label}</div>
                  </TableCell>
                  {showBillMrp && (
                    <TableCell className="text-right">
                      {r.bill_mrp !== null && !existing ? (
                        <button
                          type="button"
                          className="rounded px-1 font-mono text-xs text-amber-300 transition-colors duration-150 hover:bg-secondary"
                          title="Use as fixed MRP"
                          onClick={() => update(r.key, { pricing_mode: "fixed", fixed_mrp: r.bill_mrp })}
                          data-testid={`${t}-use-bill-mrp`}
                        >
                          {money(r.bill_mrp, cur)}
                        </button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  )}
                  <TableCell className="text-right font-mono text-xs tabular-nums">{money(r.in_qty * r.base_cost, cur)}</TableCell>
                  <TableCell>
                    <Button size="icon-xs" variant="ghost" onClick={() => onRowsChange(rows.filter((x) => x.key !== r.key))} title="Remove row" data-testid={`${t}-remove`}>
                      <X className="size-3.5" />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        <datalist id="unit-options">
          {UNITS.map((u) => (
            <option key={u} value={u} />
          ))}
        </datalist>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4 text-sm text-muted-foreground" data-testid="review-totals">
          <Button size="sm" variant="outline" onClick={() => {
            const last = rows[rows.length - 1];
            onRowsChange([...rows, { ...blankDraft(), ...(last ? { division: last.division, unit: last.unit, kind: last.kind } : {}) }]);
          }} data-testid="review-add-row-button">
            <Plus className="size-4" /> Add row
          </Button>
          <span>{rows.length} items</span>
          <span className="font-mono">{qty(totalQty)} units</span>
          <span>Cost <span className="font-mono text-foreground">{money(totalCost, cur)}</span></span>
          <span>MRP value <span className="font-mono text-emerald-400">{money(totalMrp, cur)}</span></span>
        </div>
        <Button onClick={onSave} disabled={save.isPending || !rows.length} data-testid="review-save-button">
          <Save className="size-4" /> {save.isPending ? "Saving…" : "Save to stock"}
        </Button>
      </div>
    </div>
  );
}

import { Pencil, ShoppingCart, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DIVISION_LABELS, DIVISION_TONE, KIND_LABELS } from "@/lib/divisions";
import { money, qty } from "@/lib/format";
import type { StockRow } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Props {
  rows: StockRow[];
  currency: string;
  loading: boolean;
  failed: boolean;
  onEdit: (row: StockRow) => void;
  onSell: (row: StockRow) => void;
  onDelete: (row: StockRow) => void;
  selected: Set<string>;
  onToggle: (id: string) => void;
  onToggleAll: () => void;
}

const num = "text-right font-mono tabular-nums";

export function StockTable({ rows, currency, loading, failed, onEdit, onSell, onDelete, selected, onToggle, onToggleAll }: Props) {
  const allOn = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const m = (n: number) => money(n, currency);
  const total = (f: (r: StockRow) => number) => rows.reduce((a, r) => a + f(r), 0);

  const cards = (
    <div className="space-y-2 md:hidden" data-testid="stock-cards">
      {rows.length === 0 && <p className="rounded-xl border border-border bg-card py-10 text-center text-sm text-muted-foreground">{loading ? "Loading…" : failed ? "Stock could not be loaded." : "No items."}</p>}
      {rows.map((r) => (
        <div key={r.id} className={cn("rounded-xl border border-border bg-card p-3", selected.has(r.id) && "border-primary/60 bg-primary/10", r.archived && "opacity-60")} data-testid={`stock-card-${r.code}`}>
          <div className="flex items-start gap-3">
            <Checkbox checked={selected.has(r.id)} onCheckedChange={() => onToggle(r.id)} className="mt-1" aria-label={`Select ${r.code}`} data-testid={`stock-card-select-${r.code}`} />
            <div className="min-w-0 flex-1">
              <p className="font-medium leading-tight">{r.name}</p>
              <p className="mt-0.5 font-mono text-[11px] text-sky-300">{r.code}{r.item_code && <span className="ml-1.5 text-muted-foreground">{r.item_code}</span>}</p>
              <p className="text-[11px] text-muted-foreground">{[r.category, r.subcategory].filter(Boolean).join(" › ")}{r.location && ` @ ${r.location}`}</p>
            </div>
            <div className="text-right">
              <p className="font-mono text-lg font-medium tabular-nums">{money(r.mrp, currency)}</p>
              <p className="text-[11px] text-muted-foreground">{money(r.selling_pre_gst, currency)} + {r.gst_rate}% GST</p>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-border/60 pt-2">
            <span className={cn("font-mono text-sm", r.low_stock ? "text-amber-300" : "")}>{qty(r.closing_qty)} {r.unit} in stock{r.max_discount_allowed ? <span className="ml-2 text-[11px] text-muted-foreground">max disc {r.max_discount_allowed}%</span> : null}</span>
            <div className="flex gap-1">
              <Button size="sm" variant="secondary" className="need-stock_edit" onClick={() => onEdit(r)} data-testid={`stock-card-edit-${r.code}`}>Edit</Button>
              <Button size="sm" onClick={() => onSell(r)} disabled={r.closing_qty <= 0 || r.archived} data-testid={`stock-card-sell-${r.code}`}>Sell</Button>
            </div>
          </div>
        </div>
      ))}
      {rows.length > 0 && <button type="button" onClick={onToggleAll} className="text-xs text-muted-foreground underline" data-testid="stock-cards-select-all">{allOn ? "Clear selection" : "Select all shown"}</button>}
    </div>
  );
  return (
    <>
    {cards}
    <div className="hidden md:block">
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-2xl shadow-black/20">
      <Table data-testid="stock-table">
        <TableHeader>
          <TableRow className="bg-muted/60 hover:bg-muted/60">
            <TableHead className="w-8 print:hidden">
              <Checkbox checked={allOn} indeterminate={!allOn && rows.some((r) => selected.has(r.id))} onCheckedChange={onToggleAll} aria-label="Select all" data-testid="stock-select-all" />
            </TableHead>
            <TableHead className="w-[110px]">Code</TableHead>
            <TableHead className="min-w-[200px]">Product</TableHead>
            <TableHead className="text-right">Stock in</TableHead>
            <TableHead className="owner-only text-right">Base cost</TableHead>
            <TableHead className="owner-only">Formula</TableHead>
            <TableHead className="text-right">Before GST</TableHead>
            <TableHead className="text-right">GST</TableHead>
            <TableHead className="text-right">Final price</TableHead>
            <TableHead className="text-right">Max disc</TableHead>
            <TableHead className="text-right">Sold</TableHead>
            <TableHead className="text-right">Used</TableHead>
            <TableHead className="text-right">Closing</TableHead>
            <TableHead className="owner-only text-right">Investment</TableHead>
            <TableHead className="text-right">Sold value</TableHead>
            <TableHead className="owner-only text-right">Profit</TableHead>
            <TableHead className="text-right">Discount</TableHead>
            <TableHead className="w-[120px] text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={18} className="py-14 text-center text-muted-foreground" data-testid="stock-empty">
                {loading ? "Loading stock…" : failed ? "Stock could not be loaded right now." : "No products yet — scan a bill or import an Excel list to get started."}
              </TableCell>
            </TableRow>
          )}
          {rows.map((r) => (
            <TableRow key={r.id} className={cn("even:bg-muted/30", selected.has(r.id) && "bg-primary/10 even:bg-primary/10", r.archived && "opacity-60")} data-testid={`stock-row-${r.code}`}>
              <TableCell className="print:hidden">
                <Checkbox checked={selected.has(r.id)} onCheckedChange={() => onToggle(r.id)} aria-label={`Select ${r.code}`} data-testid={`stock-select-${r.code}`} />
              </TableCell>
              <TableCell className="font-mono text-xs text-sky-300" data-testid={`stock-code-${r.code}`}>
                {r.code}
              </TableCell>
              <TableCell>
                <div className="font-medium" data-testid={`stock-name-${r.code}`}>{r.name}</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline" className={cn("h-4 px-1.5 text-[10px] font-normal", DIVISION_TONE[r.division])} data-testid={`stock-division-${r.code}`}>
                    {DIVISION_LABELS[r.division]}
                    {r.kind !== "goods" && ` · ${KIND_LABELS[r.kind]}`}
                  </Badge>
                  {r.item_code && <span className="font-mono text-[11px] text-muted-foreground">{r.item_code}</span>}
                  {r.archived && <span className="rounded border border-red-500/40 px-1 text-[10px] text-red-300">discontinued</span>}
                </div>
                {(r.category || r.subcategory || r.location || r.hsn) && (
                  <div className="mt-0.5 text-[11px] text-muted-foreground" data-testid={`stock-meta-${r.code}`}>
                    {[r.category, r.subcategory].filter(Boolean).join(" › ")}
                    {r.hsn && <span className="ml-1.5 font-mono">HSN {r.hsn}</span>}
                    {r.location && <span className="ml-1.5 text-sky-300/80">@ {r.location}</span>}
                  </div>
                )}
              </TableCell>
              <TableCell className={num}>{qty(r.in_qty)} <span className="text-[10px] text-muted-foreground">{r.unit}</span></TableCell>
              <TableCell className={cn(num, "owner-only")}>{m(r.base_cost)}</TableCell>
              <TableCell className="owner-only">
                <Badge
                  variant="outline"
                  className={cn(
                    "font-mono text-[11px] font-normal",
                    r.pricing_mode === "fixed" && "border-amber-500/40 text-amber-300",
                    r.pricing_mode === "default" && "text-muted-foreground",
                    (r.pricing_mode === "multiplier" || r.pricing_mode === "gst_margin") && "border-sky-500/40 text-sky-300",
                  )}
                  data-testid={`stock-formula-${r.code}`}
                >
                  {r.formula_label}
                </Badge>
              </TableCell>
              <TableCell className={num} data-testid={`stock-pregst-${r.code}`}>{r.kind === "raw_material" ? "—" : m(r.selling_pre_gst)}</TableCell>
              <TableCell className={cn(num, "text-xs text-amber-300")} data-testid={`stock-gst-${r.code}`}>{r.gst_rate}%<div className="text-[10px] text-muted-foreground">{m(r.gst_amount)}</div></TableCell>
              <TableCell className={cn(num, "font-medium text-foreground")} data-testid={`stock-mrp-${r.code}`}>
                <button type="button" onClick={() => onEdit(r)} className="owner-pointer rounded px-1 transition-colors duration-150 hover:bg-secondary" title="Change MRP">
                  {m(r.mrp)}
                </button>
              </TableCell>
              <TableCell className={cn(num, "text-xs")} data-testid={`stock-maxdisc-${r.code}`}>{r.max_discount_allowed ? `${r.max_discount_allowed}%` : "—"}</TableCell>
              <TableCell className={num} data-testid={`stock-sold-${r.code}`}>{qty(r.sold_qty)}</TableCell>
              <TableCell className={cn(num, "text-muted-foreground")} data-testid={`stock-used-${r.code}`}>{r.used_qty ? qty(r.used_qty) : "—"}</TableCell>
              <TableCell className={num} data-testid={`stock-closing-${r.code}`}>
                <span
                  className={cn(
                    r.closing_qty <= 0 ? "text-red-400" : r.closing_qty <= 3 ? "text-amber-300" : "text-foreground",
                  )}
                >
                  {qty(r.closing_qty)}
                </span>
                {r.low_stock && <Badge className="ml-1.5 h-4 bg-red-900 px-1 text-[10px] text-red-200" data-testid={`stock-low-${r.code}`}>LOW</Badge>}
              </TableCell>
              <TableCell className={cn(num, "owner-only")} data-testid={`stock-investment-${r.code}`}>{m(r.investment_value)}</TableCell>
              <TableCell className={num} data-testid={`stock-soldvalue-${r.code}`}>{m(r.sold_value)}</TableCell>
              <TableCell className={cn(num, "owner-only", r.profit >= 0 ? "text-emerald-400" : "text-red-400")} data-testid={`stock-profit-${r.code}`}>
                {m(r.profit)}
              </TableCell>
              <TableCell className={cn(num, "text-amber-300")} data-testid={`stock-discount-${r.code}`}>
                {m(r.discount_given)}
              </TableCell>
              <TableCell className="text-right">
                <div className="flex justify-end gap-1">
                  <Button size="icon-sm" variant="ghost" onClick={() => onSell(r)} disabled={r.closing_qty <= 0} title="Record sale" data-testid={`stock-sell-${r.code}`}>
                    <ShoppingCart className="size-4 text-emerald-400" />
                  </Button>
                  <Button size="icon-sm" variant="ghost" className="need-stock_edit" onClick={() => onEdit(r)} title="Edit" data-testid={`stock-edit-${r.code}`}>
                    <Pencil className="size-4" />
                  </Button>
                  <Button size="icon-sm" variant="ghost" className="need-stock_edit" onClick={() => onDelete(r)} title="Delete" data-testid={`stock-delete-${r.code}`}>
                    <Trash2 className="size-4 text-red-400" />
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        {rows.length > 0 && (
          <TableFooter>
            <TableRow className="bg-muted/60 font-medium" data-testid="stock-totals-row">
              <TableCell className="print:hidden" />
              <TableCell colSpan={2}>Totals · {rows.length} products</TableCell>
              <TableCell className={num}>{qty(total((r) => r.in_qty))}</TableCell>
              <TableCell className="owner-only" colSpan={2} />
              <TableCell colSpan={5} />
              <TableCell className={num}>{qty(total((r) => r.sold_qty))}</TableCell>
              <TableCell className={num}>{qty(total((r) => r.used_qty))}</TableCell>
              <TableCell className={num}>{qty(total((r) => r.closing_qty))}</TableCell>
              <TableCell className={cn(num, "owner-only")}>{m(total((r) => r.investment_value))}</TableCell>
              <TableCell className={num}>{m(total((r) => r.sold_value))}</TableCell>
              <TableCell className={cn(num, "owner-only text-emerald-400")}>{m(total((r) => r.profit))}</TableCell>
              <TableCell className={cn(num, "text-amber-300")}>{m(total((r) => r.discount_given))}</TableCell>
              <TableCell />
            </TableRow>
          </TableFooter>
        )}
      </Table>
    </div>
    </div>
    </>
  );
}

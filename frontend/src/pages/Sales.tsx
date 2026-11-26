import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { SellDialog } from "@/components/SellDialog";
import { apiDelete } from "@/lib/api";
import { errorMessage, money, qty } from "@/lib/format";
import { invalidateStock, useProducts, useSales, useSettings } from "@/lib/queries";
import type { OkResult, Sale } from "@/lib/types";
import { cn } from "@/lib/utils";

const num = "text-right font-mono tabular-nums";

export default function Sales() {
  const { settings } = useSettings();
  const sales = useSales();
  const products = useProducts();
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState<Sale | null>(null);
  const m = (n: number) => money(n, settings.currency);

  const rows = useMemo(() => {
    const list = sales.data && !sales.isError ? sales.data : [];
    const q = search.trim().toLowerCase();
    return list.filter(
      (s) =>
        (!q || `${s.product_code} ${s.product_name} ${s.note}`.toLowerCase().includes(q)) &&
        (!from || s.date >= from) &&
        (!to || s.date <= to),
    );
  }, [sales.data, sales.isError, search, from, to]);
  const sum = (f: (s: Sale) => number) => rows.reduce((a, s) => a + f(s), 0);

  const del = useMutation({
    mutationFn: (id: string) => apiDelete<OkResult>(`/sales/${id}`),
    onSuccess: async () => {
      toast.success("Sale removed — stock restored");
      setDeleting(null);
      await invalidateStock();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Outward · sales register</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Sales</h1>
        </div>
        <Button size="lg" className="bg-emerald-600 text-white hover:bg-emerald-500" onClick={() => setOpen(true)} data-testid="sales-record-button">
          <Plus className="size-4" /> Record sale
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search code, product or note" className="pl-9" data-testid="sales-search-input" />
        </div>
        <label className="space-y-1 text-xs text-muted-foreground">
          From
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} data-testid="sales-from-input" />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          To
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} data-testid="sales-to-input" />
        </label>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table data-testid="sales-table">
          <TableHeader>
            <TableRow className="bg-muted/60 hover:bg-muted/60">
              <TableHead>Date</TableHead>
              <TableHead>Code</TableHead>
              <TableHead className="min-w-[180px]">Product</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead className="text-right">MRP</TableHead>
              <TableHead className="text-right">Sold @</TableHead>
              <TableHead className="text-right">Disc %</TableHead>
              <TableHead className="text-right">Discount</TableHead>
              <TableHead className="text-right">Revenue</TableHead>
              <TableHead className="owner-only text-right">Profit</TableHead>
              <TableHead className="need-sales_delete w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={11} className="py-12 text-center text-muted-foreground" data-testid="sales-empty">
                  {sales.isLoading ? "Loading sales…" : sales.isError ? "Sales could not be loaded right now." : "No sales match."}
                </TableCell>
              </TableRow>
            )}
            {rows.map((s) => (
              <TableRow key={s.id} className="even:bg-muted/30" data-testid={`sale-row-${s.id}`}>
                <TableCell className="font-mono text-xs">{s.date}</TableCell>
                <TableCell className="font-mono text-xs text-sky-300">{s.product_code}</TableCell>
                <TableCell>
                  <div>{s.product_name}</div>
                  {s.note && <div className="text-xs text-muted-foreground">{s.note}</div>}
                </TableCell>
                <TableCell className={num}>{qty(s.qty)}</TableCell>
                <TableCell className={num}>{m(s.mrp)}</TableCell>
                <TableCell className={num}>{m(s.selling_price)}</TableCell>
                <TableCell className={cn(num, "text-amber-300")}>{s.discount_pct.toFixed(1)}%</TableCell>
                <TableCell className={cn(num, "text-amber-300")}>{m(s.discount_amount)}</TableCell>
                <TableCell className={num}>{m(s.revenue)}</TableCell>
                <TableCell className={cn(num, "owner-only", s.profit >= 0 ? "text-emerald-400" : "text-red-400")}>{m(s.profit)}</TableCell>
                <TableCell className="need-sales_delete">
                  <Button size="icon-sm" variant="ghost" onClick={() => setDeleting(s)} title="Delete sale" data-testid={`sale-delete-${s.id}`}>
                    <Trash2 className="size-4 text-red-400" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          {rows.length > 0 && (
            <TableFooter>
              <TableRow className="bg-muted/60 font-medium" data-testid="sales-totals-row">
                <TableCell colSpan={3}>{rows.length} sales</TableCell>
                <TableCell className={num}>{qty(sum((s) => s.qty))}</TableCell>
                <TableCell colSpan={3} />
                <TableCell className={cn(num, "text-amber-300")} data-testid="sales-total-discount">{m(sum((s) => s.discount_amount))}</TableCell>
                <TableCell className={num} data-testid="sales-total-revenue">{m(sum((s) => s.revenue))}</TableCell>
                <TableCell className={cn(num, "owner-only text-emerald-400")} data-testid="sales-total-profit">{m(sum((s) => s.profit))}</TableCell>
                <TableCell className="need-sales_delete" />
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>

      <SellDialog open={open} onOpenChange={setOpen} product={null} products={products.data ?? []} currency={settings.currency} />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this sale?"
        description={deleting ? `${qty(deleting.qty)} × ${deleting.product_code} on ${deleting.date} will go back into stock.` : ""}
        pending={del.isPending}
        onConfirm={() => deleting && del.mutate(deleting.id)}
      />
    </div>
  );
}

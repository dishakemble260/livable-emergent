import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, FileSpreadsheet, Plus, ScanLine, Search, ShoppingCart } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { KpiRow } from "@/components/KpiRow";
import { ProductDialog } from "@/components/ProductDialog";
import { SellDialog } from "@/components/SellDialog";
import { StockAlerts } from "@/components/StockAlerts";
import { StockTable } from "@/components/StockTable";
import { apiDelete, apiDownload } from "@/lib/api";
import { DIVISION_LABELS, DIVISION_UNIT, DIVISIONS } from "@/lib/divisions";
import { errorMessage } from "@/lib/format";
import { invalidateStock, useProducts, useSettings, useSummary } from "@/lib/queries";
import type { Division, OkResult, StockRow } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function StockPage() {
  const { settings } = useSettings();
  const products = useProducts();
  const summary = useSummary();
  const [search, setSearch] = useState("");
  const [division, setDivision] = useState<"all" | Division>("all");
  const [editing, setEditing] = useState<{ open: boolean; product: StockRow | null }>({ open: false, product: null });
  const [selling, setSelling] = useState<{ open: boolean; product: StockRow | null }>({ open: false, product: null });
  const [deleting, setDeleting] = useState<StockRow | null>(null);

  const all = products.data && !products.isError ? products.data : [];
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter(
      (r) =>
        (division === "all" || r.division === division) &&
        (!q || `${r.code} ${r.item_code} ${r.name}`.toLowerCase().includes(q)),
    );
  }, [all, search, division]);

  const del = useMutation({
    mutationFn: (id: string) => apiDelete<OkResult>(`/products/${id}`),
    onSuccess: async () => {
      toast.success(`Deleted ${deleting?.code ?? "product"}`);
      setDeleting(null);
      await invalidateStock();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Stock register</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Stock &amp; profit</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/scan" className={cn(buttonVariants({ size: "lg" }), "owner-only")} data-testid="action-scan-bill">
            <ScanLine className="size-4" /> Scan bill
          </Link>
          <Link to="/import" className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "owner-only")} data-testid="action-import-excel">
            <FileSpreadsheet className="size-4" /> Import Excel
          </Link>
          <Button variant="secondary" size="lg" onClick={() => setSelling({ open: true, product: null })} data-testid="action-quick-sale">
            <ShoppingCart className="size-4" /> Record sale
          </Button>
        </div>
      </div>

      <div className="owner-only"><KpiRow summary={summary.isError ? undefined : summary.data} currency={settings.currency} loading={summary.isLoading} /></div>

      <StockAlerts rows={all} />

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-lg border border-border bg-card p-1" data-testid="stock-division-tabs">
          {(["all", ...DIVISIONS] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDivision(d)}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm transition-colors duration-150",
                division === d ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
              data-testid={`stock-division-tab-${d}`}
            >
              {d === "all" ? "All" : DIVISION_LABELS[d]}
              <span className="ml-1.5 font-mono text-[11px] text-muted-foreground">
                {d === "all" ? all.length : all.filter((r) => r.division === d).length}
              </span>
            </button>
          ))}
        </div>
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search code, item code or name"
            className="pl-9"
            data-testid="stock-search-input"
          />
        </div>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" className="owner-only" onClick={() => apiDownload("/products/export", "stock.xlsx").catch((e) => toast.error(errorMessage(e)))} data-testid="stock-export-button">
            <Download className="size-4" /> Export Excel
          </Button>
          <Button variant="outline" className="owner-only" onClick={() => setEditing({ open: true, product: null })} data-testid="stock-add-product-button">
            <Plus className="size-4" /> Add product
          </Button>
        </div>
      </div>

      <StockTable
        rows={rows}
        currency={settings.currency}
        loading={products.isLoading}
        failed={products.isError}
        onEdit={(p) => setEditing({ open: true, product: p })}
        onSell={(p) => setSelling({ open: true, product: p })}
        onDelete={setDeleting}
      />

      <ProductDialog
        open={editing.open}
        onOpenChange={(open) => setEditing((s) => ({ ...s, open }))}
        product={editing.product}
        settings={settings}
        defaults={division === "all" ? undefined : { division, unit: DIVISION_UNIT[division], kind: division === "manufacturing" ? "raw_material" : "goods" }}
      />
      <SellDialog
        open={selling.open}
        onOpenChange={(open) => setSelling((s) => ({ ...s, open }))}
        product={selling.product}
        products={all}
        currency={settings.currency}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.code ?? ""}?`}
        description="This removes the product and all of its sales entries. This cannot be undone."
        pending={del.isPending}
        onConfirm={() => deleting && del.mutate(deleting.id)}
      />
    </div>
  );
}

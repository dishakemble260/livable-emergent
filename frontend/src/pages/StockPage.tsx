import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Archive, ArchiveRestore, ArrowDownAZ, Barcode, Download, FileSpreadsheet, Hash, MapPin, Plus, Printer, ScanLine, Search, ShoppingCart } from "lucide-react";
import { BulkCodesDialog, LocationDialog } from "@/components/BulkDialogs";
import { BulkBar } from "@/components/BulkBar";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { KpiRow } from "@/components/KpiRow";
import { ProductDialog } from "@/components/ProductDialog";
import { SellDialog } from "@/components/SellDialog";
import { StockAlerts } from "@/components/StockAlerts";
import { StockTable } from "@/components/StockTable";
import { apiDelete, apiDownload, apiPost } from "@/lib/api";
import { DIVISION_LABELS, DIVISION_UNIT, DIVISIONS } from "@/lib/divisions";
import { errorMessage } from "@/lib/format";
import { invalidateStock, useProducts, useSettings, useSummary } from "@/lib/queries";
import type { BulkActionResult, Division, OkResult, StockRow } from "@/lib/types";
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

  const navigate = useNavigate();
  const [view, setView] = useState<"active" | "archived">("active");
  const [sortBy, setSortBy] = useState<"code" | "name">("code");
  const [codesOpen, setCodesOpen] = useState(false);
  const [locOpen, setLocOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const everything = products.data && !products.isError ? products.data : [];
  const all = useMemo(() => everything.filter((r) => !r.archived), [everything]);
  const archivedCount = everything.length - all.length;
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return everything.filter(
      (r) =>
        (view === "archived" ? r.archived : !r.archived) &&
        (division === "all" || r.division === division) &&
        (!q || `${r.code} ${r.item_code} ${r.name} ${r.category ?? ""} ${r.subcategory ?? ""} ${r.hsn ?? ""} ${r.location ?? ""} ${r.supplier ?? ""}`.toLowerCase().includes(q)),
    ).sort((a, b) => (sortBy === "name" ? a.name.localeCompare(b.name) : a.code.localeCompare(b.code)));
  }, [everything, search, division, view, sortBy]);
  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    const c = search.trim().toLowerCase();
    const hit = everything.find((r) => r.code.toLowerCase() === c || (r.item_code && r.item_code.toLowerCase() === c));
    if (hit) {
      setEditing({ open: true, product: hit });
      toast.success(`${hit.code} · ${hit.name} — ${hit.closing_qty} ${hit.unit} in stock${hit.location ? ` @ ${hit.location}` : ""}`);
    }
  };
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setSelected((s) => (rows.length > 0 && rows.every((r) => s.has(r.id)) ? new Set([...s].filter((id) => !rows.some((r) => r.id === id))) : new Set([...s, ...rows.map((r) => r.id)])));
  const ids = [...selected];
  const bulk = useMutation({
    mutationFn: (action: "archive" | "restore") => apiPost<BulkActionResult>("/products/bulk-action", { ids, action }),
    onSuccess: async (r, action) => {
      toast.success(`${r.changed} item${r.changed === 1 ? "" : "s"} ${action === "archive" ? "discontinued" : "restored"}`);
      setSelected(new Set());
      await invalidateStock();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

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
          <Link to="/scan" className={cn(buttonVariants({ size: "lg" }), "need-stock_edit")} data-testid="action-scan-bill">
            <ScanLine className="size-4" /> Scan bill
          </Link>
          <Link to="/import" className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "need-stock_edit")} data-testid="action-import-excel">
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
        <div className="flex gap-1 rounded-lg border border-border bg-card p-1" data-testid="stock-view-tabs">
          {(["active", "archived"] as const).map((v) => (
            <button key={v} type="button" onClick={() => { setView(v); setSelected(new Set()); }} className={cn("rounded-md px-3 py-1.5 text-sm capitalize transition-colors duration-150", view === v ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground")} data-testid={`stock-view-${v}`}>
              {v === "archived" ? "discontinued" : v}{v === "archived" && <span className="ml-1.5 font-mono text-[11px] text-muted-foreground">{archivedCount}</span>}
            </button>
          ))}
        </div>
        <Button variant="ghost" size="sm" onClick={() => setSortBy((v) => (v === "code" ? "name" : "code"))} data-testid="stock-sort-toggle">
          <ArrowDownAZ className="size-4" /> {sortBy === "code" ? "By code" : "A–Z name"}
        </Button>
        <div className="relative w-full sm:max-w-sm sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={onSearchKey}
            placeholder="Search name, code, category, HSN, location — or scan a barcode"
            className="pl-9"
            data-testid="stock-search-input"
          />
        </div>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" className="owner-only" onClick={() => apiDownload("/products/export", "stock.xlsx").catch((e) => toast.error(errorMessage(e)))} data-testid="stock-export-button">
            <Download className="size-4" /> Export Excel
          </Button>
          <Button variant="outline" className="need-stock_edit" onClick={() => setEditing({ open: true, product: null })} data-testid="stock-add-product-button">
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
        selected={selected}
        onToggle={toggle}
        onToggleAll={toggleAll}
      />

      <BulkBar count={selected.size} onClear={() => setSelected(new Set())} testid="stock-bulk-bar">
        <Button size="sm" variant="secondary" className="owner-only" onClick={() => apiDownload(`/products/export?ids=${ids.join(",")}`, "stock-selected.xlsx").catch((e) => toast.error(errorMessage(e)))} data-testid="stock-bulk-export">
          <Download className="size-4" /> Export
        </Button>
        <Button size="sm" variant="secondary" onClick={() => navigate("/stock/print", { state: { ids } })} data-testid="stock-bulk-print">
          <Printer className="size-4" /> Print
        </Button>
        <Button size="sm" variant="secondary" onClick={() => navigate("/labels", { state: { ids, kind: "product" } })} data-testid="stock-bulk-labels">
          <Barcode className="size-4" /> Labels
        </Button>
        <Button size="sm" variant="secondary" className="need-stock_edit" onClick={() => setLocOpen(true)} data-testid="stock-bulk-location">
          <MapPin className="size-4" /> Location
        </Button>
        <Button size="sm" variant="secondary" className="need-stock_edit" onClick={() => setCodesOpen(true)} data-testid="stock-bulk-codes">
          <Hash className="size-4" /> Fill codes
        </Button>
        {view === "active" ? (
          <Button size="sm" variant="secondary" className="need-stock_edit" disabled={bulk.isPending} onClick={() => bulk.mutate("archive")} data-testid="stock-bulk-archive">
            <Archive className="size-4" /> Discontinue
          </Button>
        ) : (
          <Button size="sm" variant="secondary" className="need-stock_edit" disabled={bulk.isPending} onClick={() => bulk.mutate("restore")} data-testid="stock-bulk-restore">
            <ArchiveRestore className="size-4" /> Restore
          </Button>
        )}
      </BulkBar>
      {codesOpen && <BulkCodesDialog rows={rows.filter((r) => selected.has(r.id))} onClose={() => setCodesOpen(false)} onDone={() => { setCodesOpen(false); setSelected(new Set()); }} />}
      {locOpen && <LocationDialog ids={ids} endpoint="/products/bulk-action" locations={settings.locations ?? []} onClose={() => setLocOpen(false)} onDone={() => { setLocOpen(false); setSelected(new Set()); }} />}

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

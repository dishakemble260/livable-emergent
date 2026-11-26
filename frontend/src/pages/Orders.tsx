import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Calculator, Download, FileText, Plus, Printer, Search } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BulkBar } from "@/components/BulkBar";
import { apiDownload, apiPost } from "@/lib/api";
import { errorMessage, money } from "@/lib/format";
import { invalidateStock, useOrders, useSettings } from "@/lib/queries";
import type { BulkActionResult } from "@/lib/types";
import { cn } from "@/lib/utils";

const num = "text-right font-mono tabular-nums";

export default function Orders() {
  const { settings } = useSettings();
  const orders = useOrders();
  const navigate = useNavigate();
  const [view, setView] = useState<"active" | "archived">("active");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const everything = orders.data && !orders.isError ? orders.data : [];
  const archivedCount = everything.filter((o) => o.archived).length;
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return everything.filter((o) => (view === "archived" ? o.archived : !o.archived) && (!q || `${o.bill_no} ${o.customer_name} ${o.customer_phone}`.toLowerCase().includes(q)));
  }, [everything, view, search]);
  const m = (n: number) => money(n, settings.currency);
  const ids = [...selected];
  const allOn = rows.length > 0 && rows.every((o) => selected.has(o.id));
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setSelected((s) => (allOn ? new Set([...s].filter((id) => !rows.some((o) => o.id === id))) : new Set([...s, ...rows.map((o) => o.id)])));

  const bulk = useMutation({
    mutationFn: (action: "archive" | "restore") => apiPost<BulkActionResult>("/orders/bulk-action", { ids, action }),
    onSuccess: async (r, action) => {
      toast.success(`${r.changed} bill${r.changed === 1 ? "" : "s"} ${action === "archive" ? "archived" : "restored"}`);
      setSelected(new Set());
      await invalidateStock();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Customer bills · goods + services</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Bills</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Put the fabric sold and its stitching (or wallpaper + installation) on one bill. Print it or send it on WhatsApp. Tick several bills to export, print or archive them together.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/wallpaper-calc" className={buttonVariants({ variant: "secondary", size: "lg" })} data-testid="orders-wallpaper-calc-link">
            <Calculator className="size-4" /> Wallpaper calculator
          </Link>
          <Link to="/orders/new" className={buttonVariants({ size: "lg" })} data-testid="orders-new-button">
            <Plus className="size-4" /> New bill
          </Link>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-lg border border-border bg-card p-1" data-testid="orders-view-tabs">
          {(["active", "archived"] as const).map((v) => (
            <button key={v} type="button" onClick={() => { setView(v); setSelected(new Set()); }} className={cn("rounded-md px-3 py-1.5 text-sm capitalize transition-colors duration-150", view === v ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground")} data-testid={`orders-view-${v}`}>
              {v}{v === "archived" && <span className="ml-1.5 font-mono text-[11px] text-muted-foreground">{archivedCount}</span>}
            </button>
          ))}
        </div>
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search bill no, customer or phone" className="pl-9" data-testid="orders-search-input" />
        </div>
        <Button variant="outline" className="ml-auto" onClick={() => apiDownload("/orders/export", "bills.xlsx").catch((e) => toast.error(errorMessage(e)))} data-testid="orders-export-button">
          <Download className="size-4" /> Export Excel
        </Button>
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table data-testid="orders-table">
          <TableHeader>
            <TableRow className="bg-muted/60 hover:bg-muted/60">
              <TableHead className="w-8">
                <Checkbox checked={allOn} indeterminate={!allOn && rows.some((o) => selected.has(o.id))} onCheckedChange={toggleAll} aria-label="Select all" data-testid="orders-select-all" />
              </TableHead>
              <TableHead>Bill</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead className="text-right">Goods</TableHead>
              <TableHead className="text-right">Services</TableHead>
              <TableHead className="text-right">Discount</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Balance due</TableHead>
              <TableHead>Delivery</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={10} className="py-12 text-center text-muted-foreground" data-testid="orders-empty">
                  {orders.isLoading ? "Loading…" : orders.isError ? "Bills could not be loaded right now." : view === "archived" ? "No archived bills." : "No bills yet — create one for a fabric + stitching order."}
                </TableCell>
              </TableRow>
            )}
            {rows.map((o) => (
              <TableRow key={o.id} className={cn("even:bg-muted/30", selected.has(o.id) && "bg-primary/10 even:bg-primary/10")} data-testid={`order-row-${o.bill_no}`}>
                <TableCell>
                  <Checkbox checked={selected.has(o.id)} onCheckedChange={() => toggle(o.id)} aria-label={`Select ${o.bill_no}`} data-testid={`order-select-${o.bill_no}`} />
                </TableCell>
                <TableCell>
                  <Link to={`/orders/${o.id}`} className="flex items-center gap-1.5 font-mono text-sm text-sky-300 hover:underline" data-testid={`order-link-${o.bill_no}`}>
                    <FileText className="size-3.5" /> {o.bill_no}
                  </Link>
                </TableCell>
                <TableCell className="font-mono text-xs">{o.date}</TableCell>
                <TableCell>
                  <div className="font-medium">{o.customer_name}</div>
                  {o.customer_phone && <div className="font-mono text-xs text-muted-foreground">{o.customer_phone}</div>}
                </TableCell>
                <TableCell className={num}>{m(o.goods_total)}</TableCell>
                <TableCell className={num}>{m(o.service_total)}</TableCell>
                <TableCell className={cn(num, "text-amber-300")}>{m(o.discount_total)}</TableCell>
                <TableCell className={cn(num, "font-medium")}>{m(o.grand_total)}</TableCell>
                <TableCell className={cn(num, o.balance > 0 ? "text-red-400" : "text-emerald-400")}>{m(o.balance)}</TableCell>
                <TableCell className="text-xs" data-testid={`order-delivery-${o.bill_no}`}>
                  {o.due_date ? <span className={cn(o.status === "delivered" ? "text-emerald-400" : o.status === "ready" ? "text-sky-300" : "text-amber-300")}>{o.status} · {o.due_date}</span> : <span className="text-muted-foreground">—</span>}
                  {o.gst_invoice && <span className="ml-1.5 rounded border border-border px-1 text-[10px] text-muted-foreground">GST</span>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <BulkBar count={selected.size} onClear={() => setSelected(new Set())} testid="orders-bulk-bar">
        <Button size="sm" variant="secondary" onClick={() => apiDownload(`/orders/export?ids=${ids.join(",")}`, "bills-selected.xlsx").catch((e) => toast.error(errorMessage(e)))} data-testid="orders-bulk-export">
          <Download className="size-4" /> Export
        </Button>
        <Button size="sm" variant="secondary" onClick={() => navigate("/orders/print", { state: { ids } })} data-testid="orders-bulk-print">
          <Printer className="size-4" /> Print
        </Button>
        {view === "active" ? (
          <Button size="sm" variant="secondary" className="need-sales_delete" disabled={bulk.isPending} onClick={() => bulk.mutate("archive")} data-testid="orders-bulk-archive">
            <Archive className="size-4" /> Archive
          </Button>
        ) : (
          <Button size="sm" variant="secondary" className="need-sales_delete" disabled={bulk.isPending} onClick={() => bulk.mutate("restore")} data-testid="orders-bulk-restore">
            <ArchiveRestore className="size-4" /> Restore
          </Button>
        )}
      </BulkBar>
    </div>
  );
}

import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, PackageCheck, ShoppingCart, Truck } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { apiPatch } from "@/lib/api";
import { DIVISION_LABELS, DIVISIONS } from "@/lib/divisions";
import { errorMessage, qty } from "@/lib/format";
import { invalidateStock, useOrders, useToday } from "@/lib/queries";
import type { Order, OrderStatus, StockRow } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Stock page: low-stock items per division + bills due today / overdue for delivery. */
export function StockAlerts({ rows }: { rows: StockRow[] }) {
  const today = useToday().data?.date ?? "";
  const orders = useOrders();
  const low = rows.filter((r) => r.low_stock);
  const due = (orders.data && !orders.isError ? orders.data : [])
    .filter((o) => o.due_date && o.status !== "delivered" && (!today || o.due_date <= today))
    .sort((a, b) => a.due_date.localeCompare(b.due_date));

  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: OrderStatus }) => apiPatch<Order>(`/orders/${id}/status`, { status }),
    onSuccess: async (o) => {
      toast.success(`${o.bill_no} marked ${o.status}`);
      await invalidateStock();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (!low.length && !due.length) return null;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <div className="rounded-xl border border-red-500/25 bg-[#2a0b0b]/50 p-4" data-testid="low-stock-panel">
        <div className="mb-2 flex items-center gap-2">
          <AlertTriangle className="size-4 text-red-300" />
          <h2 className="font-heading font-semibold">Low stock</h2>
          <span className="font-mono text-xs text-red-300" data-testid="low-stock-count">{low.length}</span>
          {low.length > 0 && (
            <Link to="/purchase-orders" className={cn(buttonVariants({ size: "xs", variant: "secondary" }), "ml-auto")} data-testid="low-stock-reorder-link">
              <ShoppingCart className="size-3.5" /> Order from supplier
            </Link>
          )}
        </div>
        {!low.length && <p className="text-sm text-muted-foreground">Everything is above its alert level.</p>}
        <div className="space-y-2">
          {DIVISIONS.filter((d) => low.some((r) => r.division === d)).map((d) => (
            <div key={d}>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">{DIVISION_LABELS[d]}</p>
              {low.filter((r) => r.division === d).map((r) => (
                <div key={r.id} className="flex justify-between gap-3 text-sm" data-testid={`low-stock-item-${r.code}`}>
                  <span className="truncate"><span className="font-mono text-xs text-sky-300">{r.code}</span> {r.name}</span>
                  <span className="shrink-0 font-mono text-red-300">{qty(r.closing_qty)} / {qty(r.min_stock ?? 0)} {r.unit}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-xl border border-fuchsia-500/25 bg-[#22092a]/50 p-4" data-testid="due-orders-panel">
        <div className="mb-2 flex items-center gap-2">
          <Truck className="size-4 text-fuchsia-300" />
          <h2 className="font-heading font-semibold">Due today &amp; overdue</h2>
          <span className="font-mono text-xs text-fuchsia-300" data-testid="due-orders-count">{due.length}</span>
        </div>
        {!due.length && <p className="text-sm text-muted-foreground">No pending deliveries due.</p>}
        <div className="space-y-2">
          {due.map((o) => (
            <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 text-sm" data-testid={`due-order-${o.bill_no}`}>
              <Link to={`/orders/${o.id}`} className="min-w-0 flex-1 truncate hover:underline">
                <span className="font-mono text-xs text-sky-300">{o.bill_no}</span> {o.customer_name}
                <span className={cn("ml-2 text-xs", o.due_date < today ? "text-red-300" : "text-amber-300")}>
                  {o.due_date < today ? `overdue · ${o.due_date}` : "today"} · {o.status}
                </span>
              </Link>
              <div className="flex gap-1">
                {o.status === "pending" && (
                  <Button size="xs" variant="secondary" onClick={() => setStatus.mutate({ id: o.id, status: "ready" })} data-testid={`due-ready-${o.bill_no}`}>
                    <PackageCheck className="size-3.5" /> Ready
                  </Button>
                )}
                <Button size="xs" variant="secondary" onClick={() => setStatus.mutate({ id: o.id, status: "delivered" })} data-testid={`due-delivered-${o.bill_no}`}>
                  <CheckCircle2 className="size-3.5" /> Delivered
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

import { Link } from "react-router-dom";
import { Calculator, FileText, Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { money } from "@/lib/format";
import { useOrders, useSettings } from "@/lib/queries";
import { cn } from "@/lib/utils";

const num = "text-right font-mono tabular-nums";

export default function Orders() {
  const { settings } = useSettings();
  const orders = useOrders();
  const rows = orders.data && !orders.isError ? orders.data : [];
  const m = (n: number) => money(n, settings.currency);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Customer bills · goods + services</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Bills</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Put the fabric sold and its stitching (or wallpaper + installation) on one bill. Print it or send it on WhatsApp.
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
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table data-testid="orders-table">
          <TableHeader>
            <TableRow className="bg-muted/60 hover:bg-muted/60">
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
                <TableCell colSpan={9} className="py-12 text-center text-muted-foreground" data-testid="orders-empty">
                  {orders.isLoading ? "Loading…" : orders.isError ? "Bills could not be loaded right now." : "No bills yet — create one for a fabric + stitching order."}
                </TableCell>
              </TableRow>
            )}
            {rows.map((o) => (
              <TableRow key={o.id} className="even:bg-muted/30" data-testid={`order-row-${o.bill_no}`}>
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
    </div>
  );
}

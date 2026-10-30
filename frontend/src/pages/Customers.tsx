import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import { MessageCircle, Search } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { money } from "@/lib/format";
import { useCustomers, useOrders, useSettings } from "@/lib/queries";
import type { CustomerSummary } from "@/lib/types";
import { cn } from "@/lib/utils";
import { waPhone } from "@/pages/OrderBill";

const num = "text-right font-mono tabular-nums";

export default function Customers() {
  const { settings } = useSettings();
  const customers = useCustomers();
  const orders = useOrders();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const m = (n: number) => money(n, settings.currency);
  const q = search.trim().toLowerCase();
  const rows = (customers.data && !customers.isError ? customers.data : []).filter((c) => !q || `${c.name} ${c.phone}`.toLowerCase().includes(q));
  const owed = rows.reduce((a, c) => a + Math.max(c.balance, 0), 0);

  const reminder = (c: CustomerSummary) => {
    const unpaid = (orders.data ?? []).filter((o) => c.order_ids.includes(o.id) && o.balance > 0);
    const text = [
      `Hello ${c.name},`,
      `This is a friendly reminder from ${settings.shop_name}.`,
      ...unpaid.map((o) => `• ${o.bill_no} (${o.date}): ${m(o.balance)} due`),
      `Total balance due: ${m(c.balance)}`,
      "Thank you!",
    ].join("\n");
    return `https://wa.me/${waPhone(c.phone)}?text=${encodeURIComponent(text)}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Customer ledger</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Customers</h1>
          <p className="mt-2 text-sm text-muted-foreground">Every customer's bills, payments and balance due, grouped by phone number.</p>
        </div>
        <div className="rounded-xl border border-red-500/25 bg-[#2a0b0b]/50 px-4 py-3 text-right" data-testid="ledger-total-due">
          <p className="text-xs uppercase tracking-wider text-red-200/80">Total to collect</p>
          <p className="font-mono text-xl text-red-300">{m(owed)}</p>
        </div>
      </div>
      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or phone" className="pl-9" data-testid="ledger-search-input" />
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table data-testid="ledger-table">
          <TableHeader>
            <TableRow className="bg-muted/60 hover:bg-muted/60">
              <TableHead>Customer</TableHead>
              <TableHead className="text-right">Bills</TableHead>
              <TableHead className="text-right">Billed</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead className="text-right">Balance due</TableHead>
              <TableHead>Last bill</TableHead>
              <TableHead className="text-right">Remind</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow><TableCell colSpan={7} className="py-12 text-center text-muted-foreground" data-testid="ledger-empty">{customers.isLoading ? "Loading…" : "No customers yet — they appear here when you create bills."}</TableCell></TableRow>
            )}
            {rows.map((c) => (
              <Fragment key={c.key}>
                <TableRow className="cursor-pointer even:bg-muted/30" onClick={() => setOpen(open === c.key ? null : c.key)} data-testid={`ledger-row-${c.key}`}>
                  <TableCell>
                    <div className="font-medium">{c.name}</div>
                    <div className="font-mono text-xs text-muted-foreground">{c.phone || "no phone"}{c.pending_deliveries ? ` · ${c.pending_deliveries} to deliver` : ""}</div>
                  </TableCell>
                  <TableCell className={num}>{c.bills}</TableCell>
                  <TableCell className={num}>{m(c.total_billed)}</TableCell>
                  <TableCell className={cn(num, "text-emerald-400")}>{m(c.total_paid)}</TableCell>
                  <TableCell className={cn(num, "font-medium", c.balance > 0 ? "text-red-400" : "text-muted-foreground")} data-testid={`ledger-balance-${c.key}`}>{m(c.balance)}</TableCell>
                  <TableCell className="font-mono text-xs">{c.last_date}</TableCell>
                  <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                    {c.balance > 0 && c.phone ? (
                      <a href={reminder(c)} target="_blank" rel="noreferrer" className={cn(buttonVariants({ size: "sm" }), "bg-[#25D366] text-black hover:bg-[#1ebe5a]")} data-testid={`ledger-remind-${c.key}`}>
                        <MessageCircle className="size-3.5" /> Remind
                      </a>
                    ) : <span className="text-xs text-muted-foreground">—</span>}
                  </TableCell>
                </TableRow>
                {open === c.key && (
                  <TableRow className="bg-muted/20" data-testid={`ledger-bills-${c.key}`}>
                    <TableCell colSpan={7}>
                      <div className="flex flex-wrap gap-2 py-1">
                        {(orders.data ?? []).filter((o) => c.order_ids.includes(o.id)).map((o) => (
                          <Link key={o.id} to={`/orders/${o.id}`} className="rounded-lg border border-border bg-card px-3 py-2 text-xs transition-colors duration-150 hover:border-primary" data-testid={`ledger-bill-${o.bill_no}`}>
                            <span className="font-mono text-sky-300">{o.bill_no}</span> · {o.date} · {m(o.grand_total)}
                            <span className={cn("ml-2", o.balance > 0 ? "text-red-400" : "text-emerald-400")}>{o.balance > 0 ? `due ${m(o.balance)}` : "paid"}</span>
                          </Link>
                        ))}
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

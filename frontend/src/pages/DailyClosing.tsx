import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { CalendarCheck, ChevronLeft, ChevronRight, MessageCircle } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { modeLabel } from "@/components/PaymentModeSelect";
import { money } from "@/lib/format";
import { useDaily, useSettings, useToday, useCustomers } from "@/lib/queries";
import type { DailyClosing as Daily } from "@/lib/types";
import { cn } from "@/lib/utils";

const MODE_TONE: Record<string, string> = {
  cash: "border-emerald-500/25 bg-[#06281E]",
  upi: "border-sky-500/25 bg-[#082333]",
  card: "border-blue-500/25 bg-[#0c1a3a]",
  bank: "border-amber-500/25 bg-[#2A1805]",
};

function shiftDate(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function shareText(d: Daily, shop: string, m: (n: number) => string): string {
  return [
    `*${shop} — Day close ${d.date}*`,
    ...d.collections.filter((c) => c.amount > 0).map((c) => `${modeLabel(c.mode)}: ${m(c.amount)}`),
    `*Collected: ${m(d.collected_total)}*`,
    `Bills made: ${d.bills.length} (${m(d.billed_total)})`,
    d.counter_sales_count ? `Counter sales: ${d.counter_sales_count} (${m(d.counter_sales_total)})` : "",
    `Deliveries done: ${d.deliveries.length}`,
    d.expenses_total ? `Expenses: ${m(d.expenses_total)}` : "",
  ].filter(Boolean).join("\n");
}

export default function DailyClosing() {
  const customers = useCustomers();
  const { settings } = useSettings();
  const today = useToday().data?.date ?? "";
  const [picked, setPicked] = useState("");
  const date = picked || today;
  const daily = useDaily(date);
  const d = daily.data && !daily.isError ? daily.data : undefined;
  const m = (n: number) => money(n, settings.currency);

  const stats = d
    ? [
        { id: "bills", label: "Bills made", value: String(d.bills.length), sub: m(d.billed_total) },
        { id: "deliveries", label: "Deliveries done", value: String(d.deliveries.length), sub: `${d.due_pending} still due` },
        { id: "counter", label: "Counter sales", value: String(d.counter_sales_count), sub: m(d.counter_sales_total) },
        { id: "expenses", label: "Expenses", value: m(d.expenses_total), sub: "spent today" },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">End of day · one screen</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Daily closing</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Cash and UPI collected on bills, bills made and deliveries done for the day.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="icon" disabled={!date} onClick={() => setPicked(shiftDate(date, -1))} data-testid="daily-prev-day" aria-label="Previous day">
            <ChevronLeft className="size-4" />
          </Button>
          <Input type="date" value={date} onChange={(e) => setPicked(e.target.value)} className="w-[160px] font-mono" data-testid="daily-date-input" />
          <Button variant="outline" size="icon" disabled={!date || date >= today} onClick={() => setPicked(shiftDate(date, 1))} data-testid="daily-next-day" aria-label="Next day">
            <ChevronRight className="size-4" />
          </Button>
          {date !== today && (
            <Button variant="secondary" onClick={() => setPicked("")} data-testid="daily-today-button">Today</Button>
          )}
          {d && (
            <a href={`https://wa.me/?text=${encodeURIComponent(shareText(d, settings.shop_name, m))}`} target="_blank" rel="noreferrer" className={buttonVariants()} data-testid="daily-share-button">
              <MessageCircle className="size-4" /> Share summary
            </a>
          )}
        </div>
      </div>

      {!d && <p className="py-10 text-center text-muted-foreground" data-testid="daily-loading">{daily.isError ? "The day's summary could not be loaded." : "Loading…"}</p>}

      {d && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="col-span-2 rounded-xl border border-primary/30 bg-primary/10 p-5 md:col-span-1" data-testid="daily-collected-card">
              <p className="text-xs font-medium uppercase tracking-wider opacity-80">Collected {date === today ? "today" : d.date}</p>
              <p className="mt-2 font-mono text-3xl font-medium tabular-nums" data-testid="daily-collected-total">{m(d.collected_total)}</p>
              <p className="mt-1 text-xs text-muted-foreground">{d.payments.length} payments on bills</p>
            </motion.div>
            {d.collections.map((c, i) => (
              <motion.div key={c.mode} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.04 * (i + 1) }} className={cn("rounded-xl border p-4", MODE_TONE[c.mode])} data-testid={`daily-mode-${c.mode}`}>
                <p className="text-xs font-medium uppercase tracking-wider opacity-80">{modeLabel(c.mode)}</p>
                <p className="mt-2 font-mono text-xl tabular-nums" data-testid={`daily-mode-${c.mode}-amount`}>{m(c.amount)}</p>
                <p className="mt-1 text-xs text-muted-foreground">{c.count} payment{c.count === 1 ? "" : "s"}</p>
              </motion.div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {stats.map((s) => (
              <div key={s.id} className="rounded-xl border border-border bg-card p-4" data-testid={`daily-stat-${s.id}`}>
                <p className="text-xs text-muted-foreground">{s.label}</p>
                <p className="mt-1 font-mono text-xl tabular-nums" data-testid={`daily-stat-${s.id}-value`}>{s.value}</p>
                <p className="text-xs text-muted-foreground">{s.sub}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <ListCard title="Payments received" testid="daily-payments" empty="No payments recorded on bills.">
              {d.payments.map((p, i) => (
                <Row key={`${p.order_id}-${i}`} to={`/orders/${p.order_id}`} testid={`daily-payment-${p.bill_no}-${i}`}
                  left={<><span className="font-mono text-xs text-sky-300">{p.bill_no}</span> {p.customer}</>}
                  right={<><span className="mr-2 text-xs text-muted-foreground">{modeLabel(p.mode)}</span>{m(p.amount)}</>} />
              ))}
            </ListCard>
            <ListCard title="Bills made" testid="daily-bills" empty="No bills made.">
              {d.bills.map((b) => (
                <Row key={b.order_id} to={`/orders/${b.order_id}`} testid={`daily-bill-${b.bill_no}`}
                  left={<><span className="font-mono text-xs text-sky-300">{b.bill_no}</span> {b.customer}{b.gst_invoice && <span className="ml-1.5 rounded border border-border px-1 text-[10px] text-muted-foreground">GST</span>}</>}
                  right={<>{m(b.grand_total)}{b.balance > 0 && <span className="ml-2 text-xs text-red-400">due {m(b.balance)}</span>}</>} />
              ))}
            </ListCard>
            <ListCard title="Outstanding customer balances" testid="daily-outstanding" empty="Nobody owes you anything.">
              {(customers.data ?? []).filter((c) => c.balance > 0).sort((a, b) => b.balance - a.balance).slice(0, 10).map((c) => (
                <Row key={c.key} to={`/customers?q=${encodeURIComponent(c.phone || c.name)}`} testid={`daily-outstanding-${c.key}`}
                  left={<>{c.name}{c.phone && <span className="ml-1.5 font-mono text-xs text-muted-foreground">{c.phone}</span>}</>}
                  right={<span className="text-red-400">{m(c.balance)}</span>} />
              ))}
            </ListCard>
            <ListCard title="Deliveries done" testid="daily-deliveries" empty="No deliveries marked done.">
              {d.deliveries.map((x) => (
                <Row key={x.order_id} to={`/orders/${x.order_id}`} testid={`daily-delivery-${x.bill_no}`}
                  left={<><span className="font-mono text-xs text-sky-300">{x.bill_no}</span> {x.customer}</>}
                  right={<span className="text-xs text-muted-foreground">{x.due_date ? `due ${x.due_date}` : ""}</span>} />
              ))}
            </ListCard>
          </div>
        </>
      )}
    </div>
  );
}

function ListCard({ title, testid, empty, children }: { title: string; testid: string; empty: string; children: React.ReactNode[] }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4" data-testid={testid}>
      <div className="mb-2 flex items-center gap-2">
        <CalendarCheck className="size-4 text-primary" />
        <h2 className="font-heading font-semibold">{title}</h2>
        <span className="font-mono text-xs text-muted-foreground" data-testid={`${testid}-count`}>{children.length}</span>
      </div>
      {children.length ? <div className="divide-y divide-border">{children}</div> : <p className="text-sm text-muted-foreground">{empty}</p>}
    </div>
  );
}

function Row({ to, left, right, testid }: { to: string; left: React.ReactNode; right: React.ReactNode; testid: string }) {
  return (
    <Link to={to} className="flex items-center justify-between gap-3 py-2 text-sm transition-colors duration-150 hover:text-primary" data-testid={testid}>
      <span className="min-w-0 truncate">{left}</span>
      <span className="shrink-0 font-mono tabular-nums">{right}</span>
    </Link>
  );
}

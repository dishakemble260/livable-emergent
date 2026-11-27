import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { NumInput } from "@/components/NumInput";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DIVISION_LABELS, DIVISION_TONE, DIVISIONS } from "@/lib/divisions";
import { money, qty } from "@/lib/format";
import { usePnl, useSettings, useToday } from "@/lib/queries";
import { CashFlowCard } from "@/components/CashFlowCard";
import type { Division, PnlRow } from "@/lib/types";
import { cn } from "@/lib/utils";

const num = "text-right font-mono tabular-nums";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const periodLabel = (p: string) => (p.length === 7 ? `${MONTHS[Number(p.slice(5)) - 1]} ${p.slice(0, 4)}` : p);

export default function Reports() {
  const { settings } = useSettings();
  const today = useToday().data?.date ?? "";
  const [period, setPeriod] = useState<"month" | "year">("month");
  const [year, setYear] = useState<number | null>(null);
  const [division, setDivision] = useState<"all" | Division>("all");
  const activeYear = year ?? (today ? Number(today.slice(0, 4)) : null);
  const pnl = usePnl(period, activeYear, division);
  const rep = pnl.data && !pnl.isError ? pnl.data : undefined;
  const m = (n: number) => money(n, settings.currency);

  const row = (r: PnlRow, total = false) => (
    <TableRow key={r.period} className={cn(total ? "bg-muted/60 font-medium" : "even:bg-muted/30")} data-testid={total ? "pnl-totals-row" : `pnl-row-${r.period}`}>
      <TableCell className="font-medium">{total ? "Total" : periodLabel(r.period)}</TableCell>
      <TableCell className={num}>{m(r.sales_revenue)}</TableCell>
      <TableCell className={cn(num, "text-muted-foreground")}>{m(r.cost_of_goods)}</TableCell>
      <TableCell className={num}>{m(r.goods_profit)}</TableCell>
      <TableCell className={cn(num, "text-amber-300")}>{m(r.discount_given)}</TableCell>
      <TableCell className={num}>{m(r.service_income)}</TableCell>
      <TableCell className={cn(num, "text-muted-foreground")}>{m(r.service_cost)}</TableCell>
      <TableCell className={cn(num, "text-muted-foreground")}>{m(r.expenses)}</TableCell>
      <TableCell className={cn(num, "font-medium", r.net_profit >= 0 ? "text-emerald-400" : "text-red-400")} data-testid={total ? "pnl-total-net" : undefined}>{m(r.net_profit)}</TableCell>
    </TableRow>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Reports · all divisions</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Profit &amp; loss</h1>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex rounded-lg border border-border bg-card p-1" data-testid="pnl-period-toggle">
            {(["month", "year"] as const).map((p) => (
              <button key={p} type="button" onClick={() => setPeriod(p)} className={cn("rounded-md px-3 py-1.5 text-sm transition-colors duration-150", period === p ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground")} data-testid={`pnl-period-${p}`}>
                {p === "month" ? "Monthly" : "Yearly"}
              </button>
            ))}
          </div>
          {period === "month" && (
            <NumInput value={activeYear} onChange={(v) => setYear(v ? Math.round(v) : null)} className="w-[100px]" aria-label="Year" data-testid="pnl-year-input" />
          )}
          <Select value={division} onValueChange={(v: string) => setDivision(v as "all" | Division)}>
            <SelectTrigger className="w-[170px]" data-testid="pnl-division-select">
              <SelectValue>{(v) => (v === "all" ? "All divisions" : DIVISION_LABELS[v as Division])}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" data-testid="pnl-division-all">All divisions</SelectItem>
              {DIVISIONS.map((d) => <SelectItem key={d} value={d} data-testid={`pnl-division-${d}`}>{DIVISION_LABELS[d]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4" data-testid="division-cards">
        {DIVISIONS.map((d) => {
          const s = rep?.divisions.find((x) => x.division === d);
          return (
            <div key={d} className={cn("rounded-xl border bg-card p-4", division === d ? "border-primary" : "border-border")} data-testid={`division-card-${d}`}>
              <div className="flex items-center justify-between">
                <span className={cn("rounded border px-2 py-0.5 text-xs", DIVISION_TONE[d])}>{DIVISION_LABELS[d]}</span>
                <span className="text-xs text-muted-foreground">{s?.product_count ?? 0} items</span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                <div><dt className="text-muted-foreground">Closing stock</dt><dd className="font-mono text-sm" data-testid={`division-${d}-closing`}>{s ? m(s.closing_value) : "—"}</dd></div>
                <div><dt className="text-muted-foreground">Sales</dt><dd className="font-mono text-sm">{s ? m(s.sales_revenue) : "—"}</dd></div>
                <div><dt className="text-muted-foreground">Goods profit</dt><dd className="font-mono text-sm text-emerald-400">{s ? m(s.goods_profit) : "—"}</dd></div>
                <div><dt className="text-muted-foreground">Services</dt><dd className="font-mono text-sm">{s ? m(s.service_income) : "—"}</dd></div>
                <div><dt className="text-muted-foreground">Discount</dt><dd className="font-mono text-sm text-amber-300">{s ? m(s.discount_given) : "—"}</dd></div>
                <div><dt className="text-muted-foreground">Net (after own exp.)</dt><dd className={cn("font-mono text-sm", (s?.net_profit ?? 0) >= 0 ? "text-emerald-400" : "text-red-400")} data-testid={`division-${d}-net`}>{s ? m(s.net_profit) : "—"}</dd></div>
              </dl>
            </div>
          );
        })}
      </div>
      {rep && division === "all" && rep.general_expenses > 0 && (
        <p className="text-xs text-muted-foreground" data-testid="pnl-general-note">
          Whole-business expenses ({m(rep.general_expenses)}) are not split across divisions; they are included in the totals below.
        </p>
      )}

      {rep && rep.rows.length > 0 && (
        <div className="h-[280px] rounded-xl border border-border bg-card p-4" data-testid="pnl-chart">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rep.rows.map((r) => ({ ...r, label: periodLabel(r.period), income: r.sales_revenue + r.service_income }))}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
              <XAxis dataKey="label" stroke="#94A3B8" fontSize={12} />
              <YAxis stroke="#94A3B8" fontSize={12} />
              <Tooltip
                contentStyle={{ background: "#111827", border: "1px solid #1E293B", borderRadius: 8 }}
                formatter={(v: number) => m(v)}
              />
              <Legend />
              <Bar dataKey="income" name="Income" fill="#3B82F6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="expenses" name="Expenses" fill="#F59E0B" radius={[4, 4, 0, 0]} />
              <Bar dataKey="net_profit" name="Net profit" fill="#10B981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table data-testid="pnl-table">
          <TableHeader>
            <TableRow className="bg-muted/60 hover:bg-muted/60">
              <TableHead>{period === "month" ? "Month" : "Year"}</TableHead>
              <TableHead className="text-right">Sales</TableHead>
              <TableHead className="text-right">Cost of goods</TableHead>
              <TableHead className="text-right">Goods profit</TableHead>
              <TableHead className="text-right">Discount given</TableHead>
              <TableHead className="text-right">Service income</TableHead>
              <TableHead className="text-right">Service labour</TableHead>
              <TableHead className="text-right">Expenses</TableHead>
              <TableHead className="text-right">Net profit / loss</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(!rep || rep.rows.length === 0) && (
              <TableRow>
                <TableCell colSpan={9} className="py-12 text-center text-muted-foreground" data-testid="pnl-empty">
                  {pnl.isLoading ? "Loading…" : pnl.isError ? "Report could not be loaded right now." : "No activity in this period."}
                </TableCell>
              </TableRow>
            )}
            {rep?.rows.map((r) => row(r))}
          </TableBody>
          {rep && rep.rows.length > 0 && <TableFooter>{row(rep.totals, true)}</TableFooter>}
        </Table>
      </div>
      {rep && <p className="text-xs text-muted-foreground">Units sold in this view: <span className="font-mono">{qty(rep.totals.sold_qty)}</span></p>}
      {today && <CashFlowCard currency={settings.currency} today={today} />}
    </div>
  );
}

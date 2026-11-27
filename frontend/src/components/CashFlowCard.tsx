import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Wallet } from "lucide-react";
import { Input } from "@/components/ui/input";
import { apiGet } from "@/lib/api";
import { money } from "@/lib/format";
import type { CashFlow } from "@/lib/types";

/** Profit in hand: accounting profit vs. the money actually received and where it went. */
export function CashFlowCard({ currency, today }: { currency: string; today: string }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const cf = useQuery({ queryKey: ["cash-flow", month], queryFn: () => apiGet<CashFlow>(`/reports/cash-flow?month=${month}`), enabled: /^\d{4}-\d{2}$/.test(month) });
  const m = (n: number) => money(n, currency);
  const d = cf.data;
  const rows: [string, number, string][] = d ? [
    ["Running expenses", d.expense, "text-red-300"], ["Reinvested in stock", d.restock, "text-sky-300"],
    ["Personal withdrawals", d.withdrawal, "text-amber-300"], ["Invested elsewhere", d.investment, "text-fuchsia-300"],
  ] : [];
  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-5" data-testid="cash-flow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-heading text-lg font-semibold"><Wallet className="size-5 text-emerald-400" /> Profit in hand</h2>
        <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-8 w-[160px]" data-testid="cash-flow-month" />
      </div>
      {!d ? <p className="text-sm text-muted-foreground">{cf.isLoading ? "Loading…" : "Could not load."}</p> : (
        <div className="grid gap-4 md:grid-cols-[1fr_1.2fr]">
          <div className="space-y-2">
            <div className="rounded-lg border border-border p-3"><p className="text-xs text-muted-foreground">Accounting profit (P&L, includes unpaid bills)</p><p className="font-mono text-xl" data-testid="cash-flow-profit">{m(d.accounting_profit)}</p></div>
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3"><p className="text-xs text-muted-foreground">Money actually received</p><p className="font-mono text-xl text-emerald-400" data-testid="cash-flow-received">{m(d.received)}</p></div>
          </div>
          <div className="space-y-1.5 text-sm">
            {rows.map(([k, v, cls]) => (
              <div key={k} className="flex justify-between"><span className="text-muted-foreground">{k}</span><span className={`font-mono ${cls}`}>− {m(v)}</span></div>
            ))}
            <div className="flex justify-between border-t border-border pt-1.5 font-medium"><span>Business cash remaining</span><span className="font-mono" data-testid="cash-flow-remaining">{m(d.remaining)}</span></div>
            {Object.keys(d.by_category).length > 0 && (
              <div className="pt-2 text-xs text-muted-foreground">Biggest spends: {Object.entries(d.by_category).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${m(v)}`).join(" · ")}</div>
            )}
            <p className="pt-1 text-[11px] text-muted-foreground">Record withdrawals, investments and restocking under Expenses → "Money type"; they are not counted as running expenses.</p>
          </div>
        </div>
      )}
    </div>
  );
}

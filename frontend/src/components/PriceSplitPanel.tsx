import { money } from "@/lib/format";
import type { PriceSplit } from "@/lib/pricing";
import { cn } from "@/lib/utils";

/** Owner view of how a price is built: cost → margin → architect → before GST → GST → final. */
export function PriceSplitPanel({ split, baseCost, currency, testid, discountPct }: { split: PriceSplit; baseCost: number; currency: string; testid: string; discountPct?: number }) {
  const m = (n: number) => money(n, currency);
  const d = discountPct ?? 0;
  const over = d > split.max_discount_allowed + 1e-9;
  const loss = d > split.loss_discount_pct + 1e-9;
  const rows: [string, string, string?][] = [
    ["Base cost (excl. GST)", m(baseCost)],
    ["Your margin", m(split.owner_margin_value), "text-emerald-300"],
    ["Architect allocation", m(split.architect_value), "text-sky-300"],
    ["Selling price before GST", m(split.selling_pre_gst), "font-medium"],
    [`GST ${split.gst_rate}%`, m(split.gst_amount), "text-amber-300"],
  ];
  return (
    <div className="space-y-1 text-xs" data-testid={testid}>
      {rows.map(([k, v, cls]) => (
        <div key={k} className="flex justify-between gap-4">
          <span className="text-muted-foreground">{k}</span>
          <span className={cn("font-mono tabular-nums", cls)}>{v}</span>
        </div>
      ))}
      <div className="flex justify-between gap-4 border-t border-border pt-1 text-sm">
        <span>Final customer price (incl. GST)</span>
        <span className="font-mono font-medium tabular-nums" data-testid={`${testid}-final`}>{m(split.mrp)}</span>
      </div>
      <div className="flex flex-wrap justify-between gap-2 pt-1">
        <span className="rounded border border-border px-1.5 py-0.5" data-testid={`${testid}-max-discount`}>Max discount {split.max_discount_allowed}%</span>
        <span className="rounded border border-border px-1.5 py-0.5 text-muted-foreground">Loss beyond {split.loss_discount_pct}%</span>
      </div>
      {d > 0 && (loss || over) && (
        <p className={cn("rounded px-2 py-1", loss ? "bg-red-500/15 text-red-300" : "bg-amber-500/15 text-amber-200")} data-testid={`${testid}-warning`}>
          {loss ? `${d}% discount sells below cost.` : `${d}% is above the allowed ${split.max_discount_allowed}%.`}
        </p>
      )}
    </div>
  );
}

import { motion } from "motion/react";
import { money, qty } from "@/lib/format";
import type { Summary } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Props {
  summary: Summary | undefined;
  currency: string;
  loading: boolean;
}

export function KpiRow({ summary, currency, loading }: Props) {
  const s = summary;
  const cards = [
    {
      id: "investment",
      label: "Investment (stock in)",
      value: s ? money(s.investment_value, currency) : "—",
      sub: s ? `${qty(s.total_in_qty)} units bought` : "",
      tone: "border-sky-500/25 bg-[#082333] text-sky-50",
      subTone: "text-sky-300",
    },
    {
      id: "closing",
      label: "Closing stock value",
      value: s ? money(s.closing_value, currency) : "—",
      sub: s ? `${qty(s.closing_qty)} units on hand` : "",
      tone: "border-border bg-card",
      subTone: "text-muted-foreground",
    },
    {
      id: "sold",
      label: "Sold stock value",
      value: s ? money(s.sold_value, currency) : "—",
      sub: s ? `${qty(s.total_sold_qty)} units · ${s.sales_count} sales` : "",
      tone: "border-blue-500/25 bg-[#0c1a3a] text-blue-50",
      subTone: "text-blue-300",
    },
    {
      id: "profit",
      label: "Profit earned",
      value: s ? money(s.profit, currency) : "—",
      sub: s ? `on cost ${money(s.cost_of_sold, currency)}` : "",
      tone: "border-emerald-500/25 bg-[#06281E] text-emerald-50",
      subTone: "text-emerald-300",
    },
    {
      id: "discount",
      label: "Discount given",
      value: s ? money(s.discount_given, currency) : "—",
      sub: s && s.sold_value + s.discount_given > 0
        ? `${((s.discount_given / (s.sold_value + s.discount_given)) * 100).toFixed(1)}% off MRP`
        : "",
      tone: "border-amber-500/25 bg-[#2A1805] text-amber-50",
      subTone: "text-amber-300",
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-5" data-testid="kpi-row">
      {cards.map((c, i) => (
        <motion.div
          key={c.id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.05, duration: 0.3, ease: "easeOut" }}
          className={cn(
            "rounded-xl border p-4",
            c.tone,
            i === 0 && "col-span-2 md:col-span-1",
          )}
          data-testid={`kpi-${c.id}`}
        >
          <p className="text-xs font-medium uppercase tracking-wider opacity-80">{c.label}</p>
          <p
            className={cn("mt-2 font-mono text-xl font-medium tabular-nums md:text-2xl", loading && "animate-pulse opacity-50")}
            data-testid={`kpi-${c.id}-value`}
          >
            {c.value}
          </p>
          <p className={cn("mt-1 text-xs", c.subTone)} data-testid={`kpi-${c.id}-sub`}>
            {c.sub}
          </p>
        </motion.div>
      ))}
    </div>
  );
}

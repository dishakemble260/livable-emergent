import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { History as HistoryIcon, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiGet } from "@/lib/api";
import type { HistoryRow } from "@/lib/types";
import { cn } from "@/lib/utils";

const TYPES: Record<string, string> = {
  products: "Stock item",
  sales: "Sale",
  services: "Service job",
  orders: "Bill",
  expenses: "Expense",
  production: "Manufacturing",
  purchase_orders: "Purchase order",
  settings: "Settings",
};
const ACTION: Record<string, { label: string; tone: string }> = {
  create: { label: "added", tone: "text-emerald-400 border-emerald-500/40" },
  update: { label: "changed", tone: "text-sky-300 border-sky-500/40" },
  delete: { label: "deleted", tone: "text-red-400 border-red-500/40" },
  update_many: { label: "changed (many)", tone: "text-sky-300 border-sky-500/40" },
  delete_many: { label: "deleted (many)", tone: "text-red-400 border-red-500/40" },
};

/** Who changed what — every add, change and delete in this company. */
export default function History() {
  const [type, setType] = useState("all");
  const [q, setQ] = useState("");
  const params = new URLSearchParams({ ...(type !== "all" ? { collection: type } : {}), ...(q.trim() ? { q: q.trim() } : {}) });
  const rows = useQuery({ queryKey: ["history", type, q.trim()], queryFn: () => apiGet<HistoryRow[]>(`/history?${params}`) });
  const data = rows.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Record history</p>
        <h1 className="mt-1 flex items-center gap-2 font-heading text-3xl font-semibold tracking-tight md:text-4xl"><HistoryIcon className="size-7 text-primary" /> Who changed what</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Every item, bill, sale, expense and setting that was added, changed or deleted — with the person and the old → new values.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={type} onValueChange={(v) => setType(String(v))}>
          <SelectTrigger className="w-[180px]" data-testid="history-type-select"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all" data-testid="history-type-all">All records</SelectItem>
            {Object.entries(TYPES).map(([k, v]) => (
              <SelectItem key={k} value={k} data-testid={`history-type-${k}`}>{v}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search record or person" className="pl-9" data-testid="history-search-input" />
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table data-testid="history-table">
          <TableHeader>
            <TableRow className="bg-muted/60 hover:bg-muted/60">
              <TableHead className="w-[150px]">When</TableHead>
              <TableHead>Who</TableHead>
              <TableHead>Record</TableHead>
              <TableHead>What happened</TableHead>
              <TableHead className="min-w-[280px]">Changes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-12 text-center text-muted-foreground" data-testid="history-empty">
                  {rows.isLoading ? "Loading…" : rows.isError ? "History could not be loaded right now." : "No changes recorded yet."}
                </TableCell>
              </TableRow>
            )}
            {data.map((h) => {
              const a = ACTION[h.action] ?? ACTION.update;
              return (
                <TableRow key={h.id} className="align-top even:bg-muted/30" data-testid={`history-row-${h.id}`}>
                  <TableCell className="font-mono text-xs">{new Date(h.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</TableCell>
                  <TableCell className="text-sm">
                    <div className="font-medium">{h.actor_name || h.actor_email || "System"}</div>
                    {h.actor_name && h.actor_email && <div className="text-xs text-muted-foreground">{h.actor_email}</div>}
                  </TableCell>
                  <TableCell className="text-sm">
                    <div className="text-[11px] uppercase text-muted-foreground">{TYPES[h.collection] ?? h.collection}</div>
                    <div className="font-medium">{h.label || (h.count > 1 ? `${h.count} records` : "—")}</div>
                  </TableCell>
                  <TableCell><span className={cn("rounded border px-1.5 py-0.5 text-xs", a.tone)} data-testid={`history-action-${h.id}`}>{a.label}{h.count > 1 ? ` · ${h.count}` : ""}</span></TableCell>
                  <TableCell className="space-y-0.5 text-xs">
                    {h.changes.length === 0 ? <span className="text-muted-foreground">—</span> : h.changes.slice(0, 8).map((c) => (
                      <div key={c.field} className="font-mono">
                        <span className="text-muted-foreground">{c.field}:</span>{" "}
                        {c.old && <span className="text-red-300 line-through">{c.old}</span>}
                        {c.old && " → "}
                        <span className="text-emerald-300">{c.new || "—"}</span>
                      </div>
                    ))}
                    {h.changes.length > 8 && <div className="text-muted-foreground">+{h.changes.length - 8} more</div>}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

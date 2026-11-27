import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArchiveRestore, Archive } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiGet, apiPost } from "@/lib/api";
import { DIVISION_LABELS } from "@/lib/divisions";
import { errorMessage } from "@/lib/format";
import { invalidateStock, useProducts } from "@/lib/queries";
import { queryClient } from "@/lib/queryClient";
import type { Asset, BulkActionResult } from "@/lib/types";
import { cn } from "@/lib/utils";

type Row = { id: string; type: "Stock item" | "Asset" | "Catalog"; code: string; name: string; category: string };

/** Everything discontinued — hidden from new sales; history and old invoices stay intact. */
export default function Discontinued() {
  const products = useProducts();
  const assets = useQuery({ queryKey: ["assets"], queryFn: () => apiGet<Asset[]>("/assets") });
  const [filter, setFilter] = useState<"all" | Row["type"]>("all");
  const rows: Row[] = [
    ...(products.data ?? []).filter((p) => p.archived).map((p) => ({ id: p.id, type: "Stock item" as const, code: p.code, name: p.name, category: p.category || DIVISION_LABELS[p.division] })),
    ...(assets.data ?? []).filter((a) => a.status === "discontinued").map((a) => ({ id: a.id, type: a.kind === "catalog" ? ("Catalog" as const) : ("Asset" as const), code: a.code, name: a.name, category: a.category })),
  ].filter((r) => filter === "all" || r.type === filter);
  const restore = useMutation({
    mutationFn: (r: Row) => apiPost<BulkActionResult>(r.type === "Stock item" ? "/products/bulk-action" : "/assets/bulk-action", { ids: [r.id], action: "restore" }),
    onSuccess: async (_, r) => {
      toast.success(`${r.code} restored`);
      await Promise.all([invalidateStock(), queryClient.invalidateQueries({ queryKey: ["assets"] })]);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Not in active use</p>
        <h1 className="mt-1 flex items-center gap-2 font-heading text-3xl font-semibold tracking-tight md:text-4xl"><Archive className="size-7 text-muted-foreground" /> Discontinued</h1>
        <p className="mt-2 text-sm text-muted-foreground">These can't be put on new bills. Old invoices, sales and history are kept. Restore anything you need again.</p>
      </div>
      <div className="flex gap-1 rounded-lg border border-border bg-card p-1 w-fit">
        {(["all", "Stock item", "Asset", "Catalog"] as const).map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)} className={cn("rounded-md px-3 py-1.5 text-sm transition-colors duration-150", filter === f ? "bg-secondary" : "text-muted-foreground")} data-testid={`discontinued-filter-${f.replace(" ", "-")}`}>{f === "all" ? "All" : f}</button>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table data-testid="discontinued-table">
          <TableHeader><TableRow className="bg-muted/60 hover:bg-muted/60"><TableHead>Type</TableHead><TableHead>Code</TableHead><TableHead>Name</TableHead><TableHead>Category</TableHead><TableHead className="w-28" /></TableRow></TableHeader>
          <TableBody>
            {rows.length === 0 && <TableRow><TableCell colSpan={5} className="py-12 text-center text-muted-foreground" data-testid="discontinued-empty">Nothing discontinued.</TableCell></TableRow>}
            {rows.map((r) => (
              <TableRow key={r.id} data-testid={`discontinued-row-${r.code}`}>
                <TableCell className="text-xs uppercase text-muted-foreground">{r.type}</TableCell>
                <TableCell className="font-mono text-sm">{r.code}</TableCell>
                <TableCell>{r.name}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{r.category}</TableCell>
                <TableCell><Button size="sm" variant="secondary" className="need-stock_edit" disabled={restore.isPending} onClick={() => restore.mutate(r)} data-testid={`discontinued-restore-${r.code}`}><ArchiveRestore className="size-4" /> Restore</Button></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

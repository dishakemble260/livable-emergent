import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, PackageOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiDownload, apiGet } from "@/lib/api";
import { errorMessage, money } from "@/lib/format";
import type { PurchaseRegister } from "@/lib/types";
import { cn } from "@/lib/utils";

const num = "text-right font-mono tabular-nums";

/** Purchase register + input GST (ITC) for the month, from received PO bills and scanned supplier bills. */
export function PurchaseRegisterCard({ month, currency }: { month: string; currency: string }) {
  const rep = useQuery({ queryKey: ["purchase-register", month], queryFn: () => apiGet<PurchaseRegister>(`/reports/purchases?month=${month}`), enabled: !!month });
  const m = (n: number) => money(n, currency);
  const d = rep.data;
  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5" data-testid="purchase-register">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-heading text-xl font-semibold"><PackageOpen className="size-5 text-sky-300" /> Purchases & input GST</h2>
          <p className="text-xs text-muted-foreground">From supplier bills entered when receiving purchase orders or saving a scanned bill. Your CA should match it with GSTR-2B before claiming credit.</p>
        </div>
        <Button variant="outline" onClick={() => apiDownload(`/reports/purchases/export?month=${month}`, `purchase-register-${month}.xlsx`).catch((e) => toast.error(errorMessage(e)))} data-testid="purchase-register-export">
          <Download className="size-4" /> Purchase register Excel
        </Button>
      </div>
      {d && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {([["Taxable purchases", d.taxable], ["Input CGST", d.cgst], ["Input SGST", d.sgst], ["Input IGST", d.igst], ["Net GST payable (sales − ITC)", d.net_payable]] as const).map(([k, v]) => (
            <div key={k} className="rounded-lg border border-border p-3">
              <p className="text-[11px] text-muted-foreground">{k}</p>
              <p className={cn("font-mono text-lg", k.startsWith("Net") && (v > 0 ? "text-amber-300" : "text-emerald-400"))} data-testid={`purchase-kpi-${k.split(" ")[0].toLowerCase()}`}>{m(v)}</p>
            </div>
          ))}
        </div>
      )}
      <Table data-testid="purchase-register-table">
        <TableHeader>
          <TableRow className="bg-muted/60 hover:bg-muted/60">
            <TableHead>Bill date</TableHead><TableHead>Bill no</TableHead><TableHead>Supplier</TableHead><TableHead>From</TableHead>
            <TableHead className="text-right">Taxable</TableHead><TableHead className="text-right">GST</TableHead><TableHead className="text-right">Total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(d?.bills ?? []).length === 0 && <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground" data-testid="purchase-register-empty">{rep.isLoading ? "Loading…" : "No supplier bills recorded this month."}</TableCell></TableRow>}
          {(d?.bills ?? []).map((b) => (
            <TableRow key={b.id} data-testid={`purchase-bill-${b.bill_no}`}>
              <TableCell className="font-mono text-xs">{b.bill_date}</TableCell>
              <TableCell className="font-mono text-sm">{b.bill_no}</TableCell>
              <TableCell>{b.supplier}{b.supplier_gstin && <div className="font-mono text-[10px] text-muted-foreground">{b.supplier_gstin}</div>}</TableCell>
              <TableCell className="text-xs text-muted-foreground">{b.source === "po" ? b.po_no : "Scanned bill"}</TableCell>
              <TableCell className={num}>{m(b.taxable)}</TableCell>
              <TableCell className={num}>{m(b.cgst + b.sgst + b.igst_amount)}</TableCell>
              <TableCell className={cn(num, "font-medium")}>{m(b.total)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}

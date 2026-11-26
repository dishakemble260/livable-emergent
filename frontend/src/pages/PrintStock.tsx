import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, Printer } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { DIVISION_LABELS } from "@/lib/divisions";
import { money, qty } from "@/lib/format";
import { useCurrentCompany, useProducts, useSettings } from "@/lib/queries";

/** Printable list of the ticked stock items (price list / stock count sheet). */
export default function PrintStock() {
  const ids: string[] = (useLocation().state as { ids?: string[] } | null)?.ids ?? [];
  const products = useProducts();
  const { settings } = useSettings();
  const { company } = useCurrentCompany();
  const m = (n: number) => money(n, settings.currency);
  const rows = (products.data ?? []).filter((r) => ids.includes(r.id));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between print:hidden">
        <Link to="/" className={buttonVariants({ variant: "ghost" })} data-testid="print-stock-back"><ArrowLeft className="size-4" /> Stock</Link>
        <Button onClick={() => window.print()} disabled={!rows.length} data-testid="print-stock-button"><Printer className="size-4" /> Print {rows.length} items</Button>
      </div>
      {!rows.length ? (
        <p className="py-16 text-center text-muted-foreground" data-testid="print-stock-empty">{products.isLoading ? "Loading…" : "Nothing selected — tick items on the Stock page first."}</p>
      ) : (
        <article className="mx-auto max-w-4xl rounded-xl bg-white p-8 text-slate-900 shadow-xl print:max-w-none print:rounded-none print:p-0 print:shadow-none" data-testid="print-stock-sheet">
          <header className="flex items-center gap-3 border-b border-slate-200 pb-4">
            {company?.logo && <img src={company.logo} alt="" className="max-h-12 max-w-20 object-contain" />}
            <div>
              <h2 className="font-heading text-xl font-bold">{settings.shop_name}</h2>
              <p className="text-xs text-slate-600">Stock list · {new Date().toLocaleDateString("en-IN")} · {rows.length} items</p>
            </div>
          </header>
          <table className="mt-3 w-full text-sm">
            <thead><tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500"><th className="py-1.5">Code</th><th>Item</th><th>Division</th><th className="text-right">MRP</th><th className="text-right">Closing</th><th className="text-right">Counted</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-slate-100">
                  <td className="py-1.5 font-mono text-xs">{r.code}</td>
                  <td>{r.name}</td>
                  <td className="text-xs text-slate-600">{DIVISION_LABELS[r.division]}</td>
                  <td className="text-right font-mono">{m(r.mrp)}</td>
                  <td className="text-right font-mono">{qty(r.closing_qty)} {r.unit}</td>
                  <td className="w-24 border-b border-dotted border-slate-400" />
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      )}
    </div>
  );
}

import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, Printer } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { money } from "@/lib/format";
import { useCurrentCompany, useOrders, useSettings } from "@/lib/queries";

/** Several bills printed one after another (one bill per page). Ids come from the Bills page selection. */
export default function PrintBills() {
  const ids: string[] = (useLocation().state as { ids?: string[] } | null)?.ids ?? [];
  const orders = useOrders();
  const { settings } = useSettings();
  const { company } = useCurrentCompany();
  const m = (n: number) => money(n, settings.currency);
  const list = (orders.data ?? []).filter((o) => ids.includes(o.id));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between print:hidden">
        <Link to="/orders" className={buttonVariants({ variant: "ghost" })} data-testid="print-bills-back"><ArrowLeft className="size-4" /> Bills</Link>
        <Button onClick={() => window.print()} disabled={!list.length} data-testid="print-bills-button"><Printer className="size-4" /> Print {list.length} bills</Button>
      </div>
      {!list.length && <p className="py-16 text-center text-muted-foreground" data-testid="print-bills-empty">{orders.isLoading ? "Loading…" : "Nothing selected — tick bills on the Bills page first."}</p>}
      {list.map((o) => (
        <article key={o.id} className="print-break mx-auto max-w-3xl rounded-xl bg-white p-8 text-slate-900 shadow-xl print:max-w-none print:rounded-none print:p-0 print:shadow-none" data-testid={`print-bill-${o.bill_no}`}>
          <header className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="flex items-start gap-3">
              {company?.logo && <img src={company.logo} alt="" className="max-h-14 max-w-20 object-contain" />}
              <div>
                <h2 className="font-heading text-xl font-bold">{settings.shop_name}</h2>
                {settings.shop_address && <p className="text-xs text-slate-600">{settings.shop_address}</p>}
                {settings.shop_phone && <p className="text-xs text-slate-600">Phone: {settings.shop_phone}</p>}
                {o.gst_invoice && settings.gstin && <p className="text-xs text-slate-600">GSTIN: {settings.gstin}</p>}
              </div>
            </div>
            <div className="text-right text-sm">
              <p className="font-semibold uppercase tracking-wider">{o.gst_invoice ? "Tax invoice" : "Bill"}</p>
              <p className="font-mono">{o.bill_no}</p>
              <p className="text-slate-600">{o.date}</p>
            </div>
          </header>
          <p className="mt-3 text-sm"><span className="text-slate-500">Billed to:</span> <b>{o.customer_name}</b> {o.customer_phone && `· ${o.customer_phone}`} {o.customer_gstin && `· GSTIN ${o.customer_gstin}`}</p>
          <table className="mt-3 w-full text-sm">
            <thead><tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500"><th className="py-1.5">Item</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">Disc</th><th className="text-right">Amount</th></tr></thead>
            <tbody>
              {o.lines.map((ln, i) => (
                <tr key={i} className="border-b border-slate-100">
                  <td className="py-1.5">{ln.description}{ln.code && <span className="ml-1 font-mono text-[11px] text-slate-500">{ln.code}</span>}</td>
                  <td className="text-right font-mono">{ln.qty} {ln.unit}</td>
                  <td className="text-right font-mono">{m(ln.rate)}</td>
                  <td className="text-right font-mono">{ln.discount_pct ? `${ln.discount_pct}%` : "—"}</td>
                  <td className="text-right font-mono">{m(ln.line_total || ln.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="ml-auto mt-3 w-64 space-y-1 text-sm">
            {o.gst_invoice && <div className="flex justify-between"><span>Taxable</span><span className="font-mono">{m(o.taxable_total)}</span></div>}
            {o.gst_invoice && (o.igst ? <div className="flex justify-between"><span>IGST</span><span className="font-mono">{m(o.igst_amount)}</span></div> : <><div className="flex justify-between"><span>CGST</span><span className="font-mono">{m(o.cgst)}</span></div><div className="flex justify-between"><span>SGST</span><span className="font-mono">{m(o.sgst)}</span></div></>)}
            <div className="flex justify-between border-t border-slate-300 pt-1 font-semibold"><span>Total</span><span className="font-mono">{m(o.grand_total)}</span></div>
            <div className="flex justify-between text-slate-600"><span>Paid</span><span className="font-mono">{m(o.paid_total)}</span></div>
            <div className="flex justify-between font-medium"><span>Balance</span><span className="font-mono">{m(o.balance)}</span></div>
          </div>
          {company?.signature && <div className="mt-8 flex justify-end"><div className="text-center text-xs text-slate-600"><img src={company.signature} alt="" className="ml-auto max-h-14 max-w-40 object-contain" data-testid="print-bill-signature" /><div className="mt-1 border-t border-slate-300 pt-1">Authorised signatory · {settings.shop_name}</div></div></div>}

        </article>
      ))}
    </div>
  );
}

import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, FileCheck2, MessageCircle, Plus, Printer, XCircle } from "lucide-react";
import { waPhone } from "@/pages/OrderBill";
import { Button, buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NumInput } from "@/components/NumInput";
import { PaymentModeSelect } from "@/components/PaymentModeSelect";
import { ApiError, apiGet, apiPost } from "@/lib/api";
import { errorMessage, money } from "@/lib/format";
import { invalidateStock, useCurrentCompany, useSettings } from "@/lib/queries";
import { queryClient } from "@/lib/queryClient";
import type { Order, PaymentMode, Quotation } from "@/lib/types";
import { cn } from "@/lib/utils";

const TONE: Record<string, string> = { open: "text-sky-300 border-sky-500/40", converted: "text-emerald-400 border-emerald-500/40", cancelled: "text-muted-foreground border-border", converting: "text-amber-300 border-amber-500/40" };

export default function Quotations() {
  const { settings } = useSettings();
  const list = useQuery({ queryKey: ["quotations"], queryFn: () => apiGet<Quotation[]>("/quotations") });
  const [tab, setTab] = useState<"open" | "converted" | "cancelled">("open");
  const rows = (list.data ?? []).filter((q) => q.status === tab || (tab === "open" && q.status === "converting"));
  const m = (n: number) => money(n, settings.currency);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Before the sale</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Quotations</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Quote prices without touching stock. Converting freezes the quotation and creates the invoice.</p>
        </div>
        <Link to="/orders/new" className={buttonVariants({ size: "lg" })} data-testid="quotations-new-button"><Plus className="size-4" /> New quotation</Link>
      </div>
      <div className="flex w-fit gap-1 rounded-lg border border-border bg-card p-1">
        {(["open", "converted", "cancelled"] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={cn("rounded-md px-3 py-1.5 text-sm capitalize transition-colors duration-150", tab === t ? "bg-secondary" : "text-muted-foreground")} data-testid={`quotations-tab-${t}`}>
            {t} <span className="ml-1 font-mono text-[11px] text-muted-foreground">{(list.data ?? []).filter((q) => q.status === t).length}</span>
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table data-testid="quotations-table">
          <TableHeader><TableRow className="bg-muted/60 hover:bg-muted/60"><TableHead>Quote</TableHead><TableHead>Date</TableHead><TableHead>Customer</TableHead><TableHead className="text-right">Total</TableHead><TableHead>Status</TableHead><TableHead>Invoice</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.length === 0 && <TableRow><TableCell colSpan={6} className="py-12 text-center text-muted-foreground" data-testid="quotations-empty">{list.isLoading ? "Loading…" : `No ${tab} quotations.`}</TableCell></TableRow>}
            {rows.map((q) => (
              <TableRow key={q.id} data-testid={`quote-row-${q.quote_no}`}>
                <TableCell><Link to={`/quotations/${q.id}`} className="font-mono text-sm text-sky-300 hover:underline" data-testid={`quote-link-${q.quote_no}`}>{q.quote_no}</Link></TableCell>
                <TableCell className="font-mono text-xs">{q.date}</TableCell>
                <TableCell>{q.preview.customer_name}{q.preview.customer_gstin && <span className="ml-1.5 rounded border border-border px-1 text-[10px]">B2B</span>}</TableCell>
                <TableCell className="text-right font-mono">{m(q.preview.grand_total)}</TableCell>
                <TableCell><span className={cn("rounded border px-1.5 py-0.5 text-xs", TONE[q.status])}>{q.status}</span></TableCell>
                <TableCell>{q.order_id ? <Link to={`/orders/${q.order_id}`} className="font-mono text-xs text-emerald-400 hover:underline">{q.order_bill_no}</Link> : "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export function QuotationView() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const { company } = useCurrentCompany();
  const q = useQuery({ queryKey: ["quotations", id], queryFn: () => apiGet<Quotation>(`/quotations/${id}`) });
  const [adv, setAdv] = useState<number | null>(0);
  const [mode, setMode] = useState<PaymentMode>("cash");
  const m = (n: number) => money(n, settings.currency);
  const done = async () => Promise.all([queryClient.invalidateQueries({ queryKey: ["quotations"] }), invalidateStock()]);
  const convert = useMutation({
    mutationFn: (allowLoss: boolean) => apiPost<Order>(`/quotations/${id}/convert`, { advance_paid: adv ?? 0, advance_mode: mode, allow_loss: allowLoss }),
    onSuccess: async (o) => {
      toast.success(`Invoice ${o.bill_no} created — quotation frozen`);
      await done();
      navigate(`/orders/${o.id}`);
    },
    onError: (e) => {
      const msg = errorMessage(e);
      if (e instanceof ApiError && e.status === 409 && msg.startsWith("LOSS") && company?.role === "admin" && window.confirm(`${msg.replace(/^LOSS: /, "")}\n\nApprove this loss as owner/admin?`)) convert.mutate(true);
      else toast.error(msg);
    },
  });
  const cancel = useMutation({
    mutationFn: () => apiPost<Quotation>(`/quotations/${id}/cancel`),
    onSuccess: async () => { toast.success("Quotation cancelled"); await done(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const d = q.data;
  const o = d?.preview;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link to="/quotations" className={buttonVariants({ variant: "ghost" })} data-testid="quote-back-link"><ArrowLeft className="size-4" /> Quotations</Link>
        {d && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => window.print()} data-testid="quote-print-button"><Printer className="size-4" /> Print / PDF</Button>
            {d.preview.customer_phone && (
              <a className={buttonVariants({ variant: "secondary" })} target="_blank" rel="noreferrer" data-testid="quote-whatsapp-button"
                href={`https://wa.me/${waPhone(d.preview.customer_phone)}?text=${encodeURIComponent(
                  [`*Quotation ${d.quote_no}* — ${settings.shop_name}`, `Date: ${d.date}${d.valid_till ? ` · valid till ${d.valid_till}` : ""}`, "",
                   ...d.preview.lines.map((ln) => `• ${ln.description} — ${ln.qty} ${ln.unit} × ${m(ln.rate)}${ln.discount_pct ? ` (−${ln.discount_pct}%)` : ""} = ${m(ln.line_total || ln.amount)}`),
                   "", d.preview.discount_total ? `Discount: ${m(d.preview.discount_total)}` : "", d.preview.gst_invoice ? `GST: ${m(d.preview.tax_total)}` : "",
                   `*Total: ${m(d.preview.grand_total)}*`, "", settings.shop_phone ? `Call ${settings.shop_phone}` : ""].filter((x, i, a) => x !== "" || a[i - 1] !== "").join("\n"))}`}>
                <MessageCircle className="size-4 text-emerald-400" /> WhatsApp
              </a>
            )}
            {d.status === "open" && (
              <>
                <NumInput value={adv} onChange={setAdv} className="w-[100px]" placeholder="Advance" data-testid="quote-advance-input" />
                <PaymentModeSelect value={mode} onChange={setMode} testid="quote-advance-mode" />
                <Button onClick={() => convert.mutate(false)} disabled={convert.isPending} data-testid="quote-convert-button"><FileCheck2 className="size-4" /> Convert to invoice</Button>
                <Button variant="ghost" onClick={() => cancel.mutate()} disabled={cancel.isPending} data-testid="quote-cancel-button"><XCircle className="size-4" /> Cancel</Button>
              </>
            )}
            {d.status === "converted" && <Link to={`/orders/${d.order_id}`} className={buttonVariants()} data-testid="quote-invoice-link">Open invoice {d.order_bill_no}</Link>}
          </div>
        )}
      </div>
      {!o ? (
        <p className="py-16 text-center text-muted-foreground">{q.isLoading ? "Loading…" : "Quotation not found."}</p>
      ) : (
        <article className="mx-auto max-w-3xl rounded-xl bg-white p-8 text-slate-900 shadow-2xl print:max-w-none print:rounded-none print:p-0 print:shadow-none" data-testid="quote-paper">
          <header className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="flex items-start gap-3">
              {company?.logo && <img src={company.logo} alt="" className="max-h-14 max-w-20 object-contain" />}
              <div>
                <h2 className="font-heading text-xl font-bold">{settings.shop_name}</h2>
                {settings.shop_address && <p className="text-xs text-slate-600">{settings.shop_address}</p>}
                {settings.shop_phone && <p className="text-xs text-slate-600">Phone: {settings.shop_phone}</p>}
                {settings.gstin && <p className="text-xs text-slate-600">GSTIN: {settings.gstin}</p>}
              </div>
            </div>
            <div className="text-right text-sm">
              <p className="font-semibold uppercase tracking-wider">Quotation</p>
              <p className="font-mono" data-testid="quote-number">{d.quote_no}</p>
              <p className="text-slate-600">{d.date}{d.valid_till && ` · valid till ${d.valid_till}`}</p>
              <p className={cn("mt-1 inline-block rounded border px-1.5 text-xs uppercase", d.status === "converted" ? "border-emerald-600 text-emerald-700" : "border-slate-300 text-slate-600")} data-testid="quote-status">{d.status}{d.order_bill_no && ` → ${d.order_bill_no}`}</p>
            </div>
          </header>
          <p className="mt-3 text-sm"><span className="text-slate-500">For:</span> <b>{o.customer_name}</b> {o.customer_phone && `· ${o.customer_phone}`} {o.customer_gstin ? `· GSTIN ${o.customer_gstin}` : "· Unregistered"}</p>
          <table className="mt-3 w-full text-sm">
            <thead><tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500"><th className="py-1.5">Item</th><th>HSN</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">Disc</th>{o.gst_invoice && <th className="text-right">GST</th>}<th className="text-right">Amount</th></tr></thead>
            <tbody>
              {o.lines.map((ln, i) => (
                <tr key={i} className="border-b border-slate-100">
                  <td className="py-1.5">{ln.description}{ln.code && <span className="ml-1 font-mono text-[11px] text-slate-500">{ln.code}</span>}</td>
                  <td className="font-mono text-xs">{ln.hsn}</td>
                  <td className="text-right font-mono">{ln.qty} {ln.unit}</td>
                  <td className="text-right font-mono">{m(ln.rate)}</td>
                  <td className="text-right font-mono">{ln.discount_pct ? `${ln.discount_pct}%` : "—"}</td>
                  {o.gst_invoice && <td className="text-right font-mono text-xs">{ln.gst_pct}% · {m(ln.tax)}</td>}
                  <td className="text-right font-mono">{m(ln.line_total || ln.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="ml-auto mt-3 w-64 space-y-1 text-sm">
            <div className="flex justify-between text-slate-600"><span>Discount</span><span className="font-mono">{m(o.discount_total)}</span></div>
            {o.gst_invoice && <div className="flex justify-between"><span>Taxable</span><span className="font-mono">{m(o.taxable_total)}</span></div>}
            {o.gst_invoice && <div className="flex justify-between"><span>GST</span><span className="font-mono">{m(o.tax_total)}</span></div>}
            <div className="flex justify-between border-t border-slate-300 pt-1 font-semibold"><span>Total</span><span className="font-mono" data-testid="quote-total">{m(o.grand_total)}</span></div>
          </div>
          {company?.signature && <div className="mt-8 flex justify-end"><div className="text-center text-xs text-slate-600"><img src={company.signature} alt="" className="ml-auto max-h-14 max-w-40 object-contain" data-testid="quote-signature" /><div className="mt-1 border-t border-slate-300 pt-1">Authorised signatory · {settings.shop_name}</div></div></div>}

        </article>
      )}
    </div>
  );
}

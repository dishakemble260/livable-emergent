import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, IndianRupee, MessageCircle, PackageCheck, Printer, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { NumInput } from "@/components/NumInput";
import { modeLabel, PaymentModeSelect } from "@/components/PaymentModeSelect";
import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/api";
import { errorMessage, money, qty } from "@/lib/format";
import { invalidateStock, keys, useCurrentCompany, useSettings } from "@/lib/queries";
import { queryClient } from "@/lib/queryClient";
import type { OkResult, Order, OrderStatus, PaymentMode } from "@/lib/types";
import { cn } from "@/lib/utils";

export function waPhone(phone: string): string {
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 10) digits = `91${digits}`;
  return digits;
}

function whatsappLink(o: Order, shop: string, cur: string): string {
  const m = (n: number) => money(n, cur);
  const lines = o.lines.map((l) => `• ${l.description} — ${qty(l.qty)} ${l.unit} × ${m(l.rate)}${l.discount_pct ? ` (-${l.discount_pct}%)` : ""} = ${m(l.line_total || l.amount)}`);
  const text = [
    `*${shop}*`,
    `${o.gst_invoice ? "Tax invoice" : "Bill"} ${o.bill_no} · ${o.date}`,
    `Customer: ${o.customer_name}`,
    "",
    ...lines,
    "",
    o.gst_invoice ? `GST: ${m(o.tax_total)}` : "",
    `*Total: ${m(o.grand_total)}*`,
    o.paid_total ? `Paid: ${m(o.paid_total)}` : "",
    `Balance due: ${m(o.balance)}`,
    o.due_date && o.status !== "delivered" ? `Ready by: ${o.due_date}` : "",
    "",
    "Thank you!",
  ].filter((x, i, arr) => x !== "" || arr[i - 1] !== "").join("\n");
  return `https://wa.me/${waPhone(o.customer_phone)}?text=${encodeURIComponent(text)}`;
}

const STATUS_TONE: Record<OrderStatus, string> = {
  pending: "border-amber-500/40 text-amber-300",
  ready: "border-sky-500/40 text-sky-300",
  delivered: "border-emerald-500/40 text-emerald-300",
};

export default function OrderBill() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const { company } = useCurrentCompany();
  const [confirm, setConfirm] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [pay, setPay] = useState<number | null>(null);
  const [payNote, setPayNote] = useState("");
  const [payMode, setPayMode] = useState<PaymentMode>("cash");
  const order = useQuery({ queryKey: [...keys.orders, id], queryFn: () => apiGet<Order>(`/orders/${id}`), retry: false, enabled: !cancelled });
  const o = order.data && !order.isError ? order.data : undefined;
  const m = (n: number) => money(n, settings.currency);
  const refresh = async (updated: Order) => {
    queryClient.setQueryData([...keys.orders, id], updated);
    await invalidateStock();
  };

  const cancel = useMutation({
    mutationFn: () => apiDelete<OkResult>(`/orders/${id}`),
    onSuccess: async () => {
      toast.success("Bill cancelled — stock and services removed");
      setCancelled(true);
      navigate("/orders");
      // let the bill page unmount first so the refresh below never refetches the deleted bill
      await new Promise((r) => setTimeout(r, 0));
      queryClient.removeQueries({ queryKey: [...keys.orders, id], exact: true });
      await invalidateStock();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const status = useMutation({
    mutationFn: (s: OrderStatus) => apiPatch<Order>(`/orders/${id}/status`, { status: s }),
    onSuccess: async (u) => {
      toast.success(`Marked ${u.status}`);
      await refresh(u);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const payment = useMutation({
    mutationFn: () => apiPost<Order>(`/orders/${id}/payments`, { amount: pay, note: payNote, mode: payMode }),
    onSuccess: async (u) => {
      toast.success(`Payment recorded — balance ${m(u.balance)}`);
      setPay(null);
      setPayNote("");
      await refresh(u);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const gstCols = o?.gst_invoice ?? false;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link to="/orders" className={buttonVariants({ variant: "ghost" })} data-testid="bill-back-link"><ArrowLeft className="size-4" /> All bills</Link>
        {o && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => window.print()} data-testid="bill-print-button"><Printer className="size-4" /> Print / save PDF</Button>
            <a href={whatsappLink(o, settings.shop_name, settings.currency)} target="_blank" rel="noreferrer" className={cn(buttonVariants(), "bg-[#25D366] text-black hover:bg-[#1ebe5a]")} data-testid="bill-whatsapp-link">
              <MessageCircle className="size-4" /> Send on WhatsApp
            </a>
            <Button variant="ghost" className="need-sales_delete" onClick={() => setConfirm(true)} data-testid="bill-cancel-button"><Trash2 className="size-4 text-red-400" /> Cancel bill</Button>
          </div>
        )}
      </div>

      {o && (
        <div className="mx-auto grid max-w-3xl gap-3 sm:grid-cols-2 print:hidden">
          <div className="space-y-2 rounded-xl border border-border bg-card p-4" data-testid="bill-delivery-panel">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">Delivery {o.due_date ? `· ready by ${o.due_date}` : ""}</span>
              <span className={cn("rounded border px-2 py-0.5 text-xs", STATUS_TONE[o.status])} data-testid="bill-status">{o.status}</span>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={o.status !== "pending" || status.isPending} onClick={() => status.mutate("ready")} data-testid="bill-mark-ready"><PackageCheck className="size-4" /> Ready</Button>
              <Button size="sm" variant="secondary" disabled={o.status === "delivered" || status.isPending} onClick={() => status.mutate("delivered")} data-testid="bill-mark-delivered"><CheckCircle2 className="size-4" /> Delivered</Button>
            </div>
          </div>
          <div className="space-y-2 rounded-xl border border-border bg-card p-4" data-testid="bill-payment-panel">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">Payments</span>
              <span className={cn("font-mono", o.balance > 0 ? "text-red-400" : "text-emerald-400")} data-testid="bill-panel-balance">due {m(o.balance)}</span>
            </div>
            {o.balance > 0 && (
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (!pay || pay <= 0) return void toast.error("Enter an amount"); payment.mutate(); }}>
                <NumInput value={pay} onChange={setPay} placeholder="Amount" className="h-8 w-[110px]" data-testid="bill-payment-amount" />
                <PaymentModeSelect value={payMode} onChange={setPayMode} size="sm" testid="bill-payment-mode" />
                <Input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="Note (optional)" className="h-8 flex-1" data-testid="bill-payment-note" />
                <Button size="sm" type="submit" disabled={payment.isPending} data-testid="bill-payment-submit"><IndianRupee className="size-3.5" /> Add</Button>
              </form>
            )}
          </div>
        </div>
      )}

      {!o ? (
        <p className="py-16 text-center text-muted-foreground" data-testid="bill-loading">{order.isLoading ? "Loading bill…" : "Bill not found."}</p>
      ) : (
        <article className="mx-auto max-w-3xl rounded-xl bg-white p-8 text-slate-900 shadow-2xl print:max-w-none print:rounded-none print:p-0 print:shadow-none" data-testid="bill-paper">
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
            <div className="flex items-start gap-3">
              {company?.logo && <img src={company.logo} alt="" className="max-h-16 max-w-24 object-contain" data-testid="bill-logo" />}
              <div>
              <h1 className="font-heading text-2xl font-bold" data-testid="bill-shop-name">{settings.shop_name}</h1>
              {settings.shop_address && <p className="text-sm text-slate-600">{settings.shop_address}</p>}
              {settings.shop_phone && <p className="text-sm text-slate-600">Phone: {settings.shop_phone}</p>}
              {o.gst_invoice && settings.gstin && <p className="font-mono text-sm text-slate-700" data-testid="bill-shop-gstin">GSTIN: {settings.gstin}</p>}
              </div>
            </div>
            <div className="text-right text-sm">
              <p className="font-heading text-lg font-semibold" data-testid="bill-title">{o.gst_invoice ? "TAX INVOICE" : "INVOICE"}</p>
              <p className="font-mono" data-testid="bill-number">{o.bill_no}</p>
              <p className="text-slate-600">{o.date}</p>
              {o.due_date && <p className="text-slate-600">Ready by {o.due_date}</p>}
            </div>
          </header>
          <div className="py-4 text-sm">
            <p className="text-xs uppercase tracking-wider text-slate-500">Bill to</p>
            <p className="font-medium" data-testid="bill-customer">{o.customer_name}</p>
            {o.customer_phone && <p className="text-slate-600">{o.customer_phone}</p>}
            {o.customer_gstin && <p className="font-mono text-slate-700">GSTIN: {o.customer_gstin}</p>}
          </div>
          <table className="w-full text-sm" data-testid="bill-lines">
            <thead>
              <tr className="border-y border-slate-200 text-left text-xs uppercase tracking-wider text-slate-500">
                <th className="py-2">Description</th>
                {gstCols && <th className="py-2">HSN/SAC</th>}
                <th className="py-2 text-right">Qty</th>
                <th className="py-2 text-right">Rate</th>
                <th className="py-2 text-right">Disc.</th>
                {gstCols && <th className="py-2 text-right">Taxable</th>}
                {gstCols && <th className="py-2 text-right">GST</th>}
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {o.lines.map((l) => (
                <tr key={l.ref_id} className="border-b border-slate-100">
                  <td className="py-2">{l.description}{!gstCols && <span className="ml-2 text-xs text-slate-500">{l.kind === "service" ? "service" : l.code}</span>}</td>
                  {gstCols && <td className="py-2 font-mono text-xs">{l.hsn || "—"}</td>}
                  <td className="py-2 text-right font-mono">{qty(l.qty)} {l.unit}</td>
                  <td className="py-2 text-right font-mono">{m(l.rate)}</td>
                  <td className="py-2 text-right font-mono">{l.discount_pct ? `${l.discount_pct}%` : "—"}</td>
                  {gstCols && <td className="py-2 text-right font-mono">{m(l.taxable)}</td>}
                  {gstCols && <td className="py-2 text-right font-mono">{l.gst_pct}% · {m(l.tax)}</td>}
                  <td className="py-2 text-right font-mono">{m(l.line_total || l.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="ml-auto mt-4 w-full max-w-xs space-y-1 text-sm" data-testid="bill-totals">
            {gstCols ? (
              <>
                <div className="flex justify-between"><dt className="text-slate-600">Taxable value</dt><dd className="font-mono" data-testid="bill-taxable">{m(o.taxable_total)}</dd></div>
                {o.igst ? (
                  <div className="flex justify-between"><dt className="text-slate-600">IGST</dt><dd className="font-mono" data-testid="bill-igst">{m(o.igst_amount)}</dd></div>
                ) : (
                  <>
                    <div className="flex justify-between"><dt className="text-slate-600">CGST</dt><dd className="font-mono" data-testid="bill-cgst">{m(o.cgst)}</dd></div>
                    <div className="flex justify-between"><dt className="text-slate-600">SGST</dt><dd className="font-mono" data-testid="bill-sgst">{m(o.sgst)}</dd></div>
                  </>
                )}
                <p className="text-right text-[11px] text-slate-500">{o.gst_mode === "inclusive" ? "Prices include GST" : "GST added to prices"}</p>
              </>
            ) : (
              <>
                <div className="flex justify-between"><dt className="text-slate-600">Items</dt><dd className="font-mono">{m(o.goods_total)}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-600">Services</dt><dd className="font-mono">{m(o.service_total)}</dd></div>
              </>
            )}
            {o.discount_total > 0 && <div className="flex justify-between"><dt className="text-slate-600">You saved</dt><dd className="font-mono">{m(o.discount_total)}</dd></div>}
            <div className="flex justify-between border-t border-slate-300 pt-1 text-base font-semibold"><dt>Total</dt><dd className="font-mono" data-testid="bill-total">{m(o.grand_total)}</dd></div>
            {o.payments.map((p) => (
              <div key={p.id} className="flex justify-between text-slate-600"><dt>Paid {p.date} · {modeLabel(p.mode)}{p.note && p.note.toLowerCase() !== p.mode ? ` · ${p.note}` : ""}</dt><dd className="font-mono">{m(p.amount)}</dd></div>
            ))}
            <div className="flex justify-between font-medium"><dt>Balance due</dt><dd className="font-mono" data-testid="bill-balance">{m(o.balance)}</dd></div>
          </dl>
          {o.note && <p className="mt-6 text-sm text-slate-600">Note: {o.note}</p>}
          {company?.signature && <div className="mt-8 flex justify-end"><div className="text-center text-xs text-slate-600"><img src={company.signature} alt="" className="ml-auto max-h-14 max-w-40 object-contain" data-testid="bill-signature" /><div className="mt-1 border-t border-slate-300 pt-1">Authorised signatory · {settings.shop_name}</div></div></div>}

          <p className="mt-10 text-center text-xs text-slate-400">Thank you for shopping with {settings.shop_name}</p>
        </article>
      )}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Cancel ${o?.bill_no ?? "bill"}?`}
        description="Its items go back into stock and its service jobs are removed."
        confirmLabel="Cancel bill"
        pending={cancel.isPending}
        onConfirm={() => cancel.mutate()}
      />
    </div>
  );
}

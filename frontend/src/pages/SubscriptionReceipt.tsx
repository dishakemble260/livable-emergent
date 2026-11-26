import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { apiGet } from "@/lib/api";
import { inr } from "@/lib/razorpay";
import type { ReceiptOut } from "@/lib/types";

export default function SubscriptionReceipt() {
  const { id = "" } = useParams();
  const q = useQuery({ queryKey: ["receipt", id], queryFn: () => apiGet<ReceiptOut>(`/billing/payments/${id}/receipt`) });
  const r = q.data;
  return (
    <div className="space-y-4">
      <div className="flex gap-2 print:hidden">
        <Link to="/billing" className={buttonVariants({ variant: "ghost" })}><ArrowLeft className="size-4" /> Billing</Link>
        <Button onClick={() => window.print()} disabled={!r} data-testid="receipt-print-button"><Printer className="size-4" /> Print / Save PDF</Button>
      </div>
      {!r ? (
        <p className="py-10 text-center text-muted-foreground">{q.isError ? "Receipt not available." : "Loading…"}</p>
      ) : (
        <article className="mx-auto max-w-3xl rounded-xl bg-white p-8 text-slate-900 shadow-2xl print:shadow-none" data-testid="receipt-paper">
          <header className="flex flex-wrap justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <h1 className="font-heading text-2xl font-bold">{r.seller_name}</h1>
              {r.seller_address && <p className="text-sm text-slate-600">{r.seller_address}</p>}
              {r.seller_gstin && <p className="font-mono text-sm">GSTIN: {r.seller_gstin}</p>}
              <p className="text-sm text-slate-600">{r.support_email} {r.support_phone}</p>
            </div>
            <div className="text-right text-sm">
              <p className="font-heading text-lg font-semibold">{r.seller_gstin ? "TAX INVOICE" : "RECEIPT"}</p>
              <p className="font-mono" data-testid="receipt-invoice-no">{r.payment.invoice_no}</p>
              <p className="text-slate-600">{r.payment.paid_at.slice(0, 10)}</p>
              {r.payment.status === "refunded" && <p className="font-semibold text-red-600">REFUNDED {r.payment.refunded_at.slice(0, 10)}</p>}
            </div>
          </header>
          <div className="py-4 text-sm">
            <p className="text-xs uppercase tracking-wider text-slate-500">Billed to</p>
            <p className="font-semibold">{r.buyer_name}</p>
            <p className="text-slate-600">{r.buyer_email}</p>
            {r.buyer_gstin && <p className="font-mono">GSTIN: {r.buyer_gstin}</p>}
            {r.buyer_state && <p className="text-slate-600">State: {r.buyer_state}</p>}
          </div>
          <table className="w-full text-sm">
            <thead><tr className="border-y border-slate-200 text-left text-xs uppercase text-slate-500"><th className="py-2">Description</th><th>SAC</th><th className="text-right">Taxable value</th></tr></thead>
            <tbody>
              <tr className="border-b border-slate-100">
                <td className="py-3">Bill2Stock {r.payment.plan_name} subscription · {r.payment.period_start.slice(0, 10)} to {r.payment.period_end.slice(0, 10)}</td>
                <td className="font-mono">{r.sac}</td>
                <td className="text-right font-mono">{inr(r.payment.base)}</td>
              </tr>
            </tbody>
          </table>
          <dl className="ml-auto mt-4 w-64 space-y-1 text-sm" data-testid="receipt-totals">
            {r.cgst > 0 && <div className="flex justify-between"><dt>CGST {r.payment.gst_pct / 2}%</dt><dd className="font-mono">{inr(r.cgst)}</dd></div>}
            {r.sgst > 0 && <div className="flex justify-between"><dt>SGST {r.payment.gst_pct / 2}%</dt><dd className="font-mono">{inr(r.sgst)}</dd></div>}
            {r.igst > 0 && <div className="flex justify-between"><dt>IGST {r.payment.gst_pct}%</dt><dd className="font-mono">{inr(r.igst)}</dd></div>}
            <div className="flex justify-between border-t border-slate-200 pt-1 font-semibold"><dt>Total paid</dt><dd className="font-mono">{inr(r.payment.total)}</dd></div>
          </dl>
          <p className="mt-8 text-xs text-slate-500">Paid via Razorpay ({r.payment.method || "online"}) · Payment ID {r.payment.razorpay_payment_id}</p>
        </article>
      )}
    </div>
  );
}

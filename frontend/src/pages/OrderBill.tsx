import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, MessageCircle, Printer, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { apiDelete, apiGet } from "@/lib/api";
import { errorMessage, money, qty } from "@/lib/format";
import { invalidateStock, keys, useSettings } from "@/lib/queries";
import { queryClient } from "@/lib/queryClient";
import type { OkResult, Order } from "@/lib/types";

function whatsappLink(o: Order, shop: string, cur: string): string {
  const m = (n: number) => money(n, cur);
  const lines = o.lines.map((l) => `• ${l.description} — ${qty(l.qty)} ${l.unit} × ${m(l.rate)}${l.discount_pct ? ` (-${l.discount_pct}%)` : ""} = ${m(l.amount)}`);
  const text = [
    `*${shop}*`,
    `Bill ${o.bill_no} · ${o.date}`,
    `Customer: ${o.customer_name}`,
    "",
    ...lines,
    "",
    o.discount_total ? `Discount: ${m(o.discount_total)}` : "",
    `*Total: ${m(o.grand_total)}*`,
    o.advance_paid ? `Advance paid: ${m(o.advance_paid)}` : "",
    `Balance due: ${m(o.balance)}`,
    "",
    "Thank you!",
  ].filter((x, i, arr) => x !== "" || arr[i - 1] !== "").join("\n");
  let digits = o.customer_phone.replace(/\D/g, "");
  if (digits.length === 10) digits = `91${digits}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export default function OrderBill() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const [confirm, setConfirm] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const order = useQuery({ queryKey: [...keys.orders, id], queryFn: () => apiGet<Order>(`/orders/${id}`), retry: false, enabled: !cancelled });
  const o = order.data && !order.isError ? order.data : undefined;
  const m = (n: number) => money(n, settings.currency);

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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link to="/orders" className={buttonVariants({ variant: "ghost" })} data-testid="bill-back-link"><ArrowLeft className="size-4" /> All bills</Link>
        {o && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => window.print()} data-testid="bill-print-button"><Printer className="size-4" /> Print / save PDF</Button>
            <a href={whatsappLink(o, settings.shop_name, settings.currency)} target="_blank" rel="noreferrer" className={buttonVariants({ className: "bg-[#25D366] text-black hover:bg-[#1ebe5a]" })} data-testid="bill-whatsapp-link">
              <MessageCircle className="size-4" /> Send on WhatsApp
            </a>
            <Button variant="ghost" onClick={() => setConfirm(true)} data-testid="bill-cancel-button"><Trash2 className="size-4 text-red-400" /> Cancel bill</Button>
          </div>
        )}
      </div>

      {!o ? (
        <p className="py-16 text-center text-muted-foreground" data-testid="bill-loading">{order.isLoading ? "Loading bill…" : "Bill not found."}</p>
      ) : (
        <article className="mx-auto max-w-3xl rounded-xl bg-white p-8 text-slate-900 shadow-2xl print:max-w-none print:rounded-none print:p-0 print:shadow-none" data-testid="bill-paper">
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <h1 className="font-heading text-2xl font-bold" data-testid="bill-shop-name">{settings.shop_name}</h1>
              {settings.shop_address && <p className="text-sm text-slate-600">{settings.shop_address}</p>}
              {settings.shop_phone && <p className="text-sm text-slate-600">Phone: {settings.shop_phone}</p>}
            </div>
            <div className="text-right text-sm">
              <p className="font-heading text-lg font-semibold">INVOICE</p>
              <p className="font-mono" data-testid="bill-number">{o.bill_no}</p>
              <p className="text-slate-600">{o.date}</p>
            </div>
          </header>
          <div className="py-4 text-sm">
            <p className="text-xs uppercase tracking-wider text-slate-500">Bill to</p>
            <p className="font-medium" data-testid="bill-customer">{o.customer_name}</p>
            {o.customer_phone && <p className="text-slate-600">{o.customer_phone}</p>}
          </div>
          <table className="w-full text-sm" data-testid="bill-lines">
            <thead>
              <tr className="border-y border-slate-200 text-left text-xs uppercase tracking-wider text-slate-500">
                <th className="py-2">Description</th>
                <th className="py-2 text-right">Qty</th>
                <th className="py-2 text-right">Rate</th>
                <th className="py-2 text-right">Disc.</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {o.lines.map((l) => (
                <tr key={l.ref_id} className="border-b border-slate-100">
                  <td className="py-2">
                    {l.description}
                    <span className="ml-2 text-xs text-slate-500">{l.kind === "service" ? "service" : l.code}</span>
                  </td>
                  <td className="py-2 text-right font-mono">{qty(l.qty)} {l.unit}</td>
                  <td className="py-2 text-right font-mono">{m(l.rate)}</td>
                  <td className="py-2 text-right font-mono">{l.discount_pct ? `${l.discount_pct}%` : "—"}</td>
                  <td className="py-2 text-right font-mono">{m(l.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="ml-auto mt-4 w-full max-w-xs space-y-1 text-sm">
            <div className="flex justify-between"><dt className="text-slate-600">Items</dt><dd className="font-mono">{m(o.goods_total)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-600">Services</dt><dd className="font-mono">{m(o.service_total)}</dd></div>
            {o.discount_total > 0 && <div className="flex justify-between"><dt className="text-slate-600">You saved</dt><dd className="font-mono">{m(o.discount_total)}</dd></div>}
            <div className="flex justify-between border-t border-slate-300 pt-1 text-base font-semibold"><dt>Total</dt><dd className="font-mono" data-testid="bill-total">{m(o.grand_total)}</dd></div>
            {o.advance_paid > 0 && <div className="flex justify-between"><dt className="text-slate-600">Advance paid</dt><dd className="font-mono">{m(o.advance_paid)}</dd></div>}
            <div className="flex justify-between font-medium"><dt>Balance due</dt><dd className="font-mono" data-testid="bill-balance">{m(o.balance)}</dd></div>
          </dl>
          {o.note && <p className="mt-6 text-sm text-slate-600">Note: {o.note}</p>}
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

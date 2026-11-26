import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Crown, CreditCard, Receipt, Sparkles } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiPost, apiPut } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { inr, payForPlan, timeLeft } from "@/lib/razorpay";
import { useBilling, usePublicConfig } from "@/lib/queries";
import { queryClient } from "@/lib/queryClient";
import type { BillingDetails, BillingOut } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS_TONE: Record<string, string> = {
  paid: "border-emerald-500/40 text-emerald-300", created: "border-amber-500/40 text-amber-300", failed: "border-red-500/40 text-red-300",
  cancelled: "border-border text-muted-foreground", refunded: "border-sky-500/40 text-sky-300",
};
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—");

export default function Billing() {
  const billing = useBilling();
  const cfg = usePublicConfig().data;
  const [busy, setBusy] = useState("");
  const b = billing.data;
  const refresh = () => Promise.all(["billing", "companies", "account"].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));

  const buy = async (planId: string) => {
    setBusy(planId);
    try {
      const res: BillingOut = await payForPlan(planId);
      toast.success(`Payment confirmed — your plan is active until ${fmt(res.expires_at)}`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy("");
      await refresh();
    }
  };
  const trial = useMutation({
    mutationFn: () => apiPost<BillingOut>("/billing/start-trial"),
    onSuccess: async () => {
      toast.success("Your free trial has started");
      await refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (!b) return <p className="py-10 text-center text-muted-foreground">{billing.isError ? "Billing could not be loaded." : "Loading…"}</p>;
  const left = timeLeft(b.expires_at);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Subscription</p>
        <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Billing</h1>
      </div>

      <div className={cn("flex flex-wrap items-center gap-4 rounded-xl border p-5", b.active ? "border-emerald-500/30 bg-emerald-500/10" : "border-amber-500/30 bg-amber-500/10")} data-testid="billing-status-card">
        {b.is_platform_owner ? <Crown className="size-6 text-amber-300" /> : <Sparkles className="size-6 text-emerald-300" />}
        <div className="flex-1">
          <p className="font-heading text-lg font-semibold" data-testid="billing-plan-name">
            {b.kind === "complimentary" ? "Complimentary access" : b.kind === "trial" ? "Free trial" : b.kind === "paid" ? `${b.plan_name} plan` : "No plan yet"}
            {!b.active && b.kind !== "none" && <span className="ml-2 text-sm text-amber-300">expired</span>}
          </p>
          <p className="text-sm text-muted-foreground" data-testid="billing-expiry">
            {b.kind === "complimentary" ? "Never expires · not billed" : b.expires_at ? `${b.active ? "Valid until" : "Ended on"} ${fmt(b.expires_at)}${b.active ? ` · ${left}` : ""}` : "Pick a plan to open your companies."}
          </p>
          {!b.active && b.kind !== "none" && <p className="mt-1 text-xs text-muted-foreground">Your data is safe — renew to open your companies again.</p>}
        </div>
        {b.trial_available && (
          <Button onClick={() => trial.mutate()} disabled={trial.isPending} data-testid="billing-start-trial">Start {cfg?.trial_days ?? 2}-day free trial</Button>
        )}
      </div>

      {!b.is_platform_owner && (
        <section className="space-y-3">
          <h2 className="font-heading text-xl font-semibold">{b.kind === "paid" ? "Renew or change plan" : "Choose a plan"}</h2>
          {b.kind === "paid" && b.active && <p className="text-sm text-muted-foreground">A new purchase starts when your current plan ends, so you never lose days.</p>}
          {!b.payments_enabled && <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200" data-testid="billing-payments-off">Online payments are being set up. Contact support to activate a plan.</p>}
          <div className="grid gap-3 md:grid-cols-3">
            {(cfg?.plans ?? []).map((p) => {
              const gst = Math.round(p.price * (cfg?.gst_pct ?? 18)) / 100;
              return (
                <div key={p.id} className="flex flex-col rounded-xl border border-border bg-card p-5" data-testid={`billing-plan-${p.id}`}>
                  <p className="font-heading text-lg font-semibold">{p.name}</p>
                  <p className="mt-2 font-mono text-3xl">{inr(p.price)}</p>
                  <p className="text-xs text-muted-foreground">+ {cfg?.gst_pct}% GST {inr(gst)} = <b>{inr(p.price + gst)}</b> · {p.days} days</p>
                  <Button className="mt-4" disabled={!b.payments_enabled || !!busy || b.status === "suspended"} onClick={() => buy(p.id)} data-testid={`billing-buy-${p.id}`}>
                    <CreditCard className="size-4" /> {busy === p.id ? "Opening…" : `Pay ${inr(p.price + gst)}`}
                  </Button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <DetailsCard details={b.details} />

      <section className="space-y-3">
        <h2 className="font-heading text-xl font-semibold">Payment history</h2>
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table data-testid="billing-payments-table">
            <TableHeader>
              <TableRow className="bg-muted/60 hover:bg-muted/60">
                <TableHead>Date</TableHead><TableHead>Plan</TableHead><TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">GST</TableHead><TableHead className="text-right">Total</TableHead><TableHead>Status</TableHead><TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {b.payments.length === 0 && <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">No payments yet.</TableCell></TableRow>}
              {b.payments.map((p) => (
                <TableRow key={p.id} className="even:bg-muted/30" data-testid={`billing-payment-${p.id}`}>
                  <TableCell className="font-mono text-xs">{(p.paid_at || p.created_at).slice(0, 10)}</TableCell>
                  <TableCell>{p.plan_name}</TableCell>
                  <TableCell className="text-right font-mono">{inr(p.base)}</TableCell>
                  <TableCell className="text-right font-mono">{inr(p.gst)}</TableCell>
                  <TableCell className="text-right font-mono">{inr(p.total)}</TableCell>
                  <TableCell><span className={cn("rounded border px-1.5 py-0.5 text-xs", STATUS_TONE[p.status])}>{p.status === "created" ? "pending" : p.status}</span></TableCell>
                  <TableCell>
                    {(p.status === "paid" || p.status === "refunded") && (
                      <Link to={`/billing/receipt/${p.id}`} className={buttonVariants({ size: "xs", variant: "secondary" })} data-testid={`billing-receipt-${p.id}`}><Receipt className="size-3.5" /> Receipt</Link>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}

function DetailsCard({ details }: { details: BillingDetails }) {
  const [d, setD] = useState(details);
  const save = useMutation({
    mutationFn: () => apiPut<BillingDetails>("/billing/details", d),
    onSuccess: () => toast.success("Billing details saved"),
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <form className="grid gap-3 rounded-xl border border-border bg-card p-5 md:grid-cols-[1.4fr_1fr_1fr_auto] md:items-end" onSubmit={(e) => { e.preventDefault(); save.mutate(); }} data-testid="billing-details-form">
      <div className="space-y-1.5 md:col-span-4"><p className="font-medium">Details for your tax invoice</p></div>
      <Input value={d.business_name} onChange={(e) => setD({ ...d, business_name: e.target.value })} placeholder="Business name" data-testid="billing-business-name" />
      <Input value={d.gstin} onChange={(e) => setD({ ...d, gstin: e.target.value.toUpperCase() })} placeholder="GSTIN (optional)" className="font-mono" data-testid="billing-gstin" />
      <Input value={d.state} onChange={(e) => setD({ ...d, state: e.target.value })} placeholder="State (e.g. Karnataka)" data-testid="billing-state" />
      <Button type="submit" variant="secondary" disabled={save.isPending} data-testid="billing-details-save">Save</Button>
    </form>
  );
}

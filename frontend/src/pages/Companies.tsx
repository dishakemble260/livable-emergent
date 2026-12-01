import { useState } from "react";
import { AccountDeleteCard } from "@/components/AccountDeleteCard";
import { useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Link } from "react-router-dom";
import { Archive, ArchiveRestore, Building2, Crown, Eye, Plus, Sparkles } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { timeLeft } from "@/lib/razorpay";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { apiPatch, apiPost } from "@/lib/api";
import { getCompanyId, selectCompany } from "@/lib/company";
import { errorMessage } from "@/lib/format";
import { useAccount, useBilling, useCompanies, useMe } from "@/lib/queries";
import { queryClient } from "@/lib/queryClient";
import type { CompanyOut } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function Companies() {
  const navigate = useNavigate();
  const me = useMe();
  const account = useAccount();
  const companies = useCompanies();
  const [name, setName] = useState("");
  const [archiving, setArchiving] = useState<CompanyOut | null>(null);
  const billing = useBilling().data;
  const acc = account.data;
  const all = companies.data ?? [];
  const list = all.filter((c) => !c.is_demo);
  const demo = all.find((c) => c.is_demo);
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["companies"] }), queryClient.invalidateQueries({ queryKey: ["account"] })]);

  const open = (c: CompanyOut) => {
    selectCompany(c.id);
    navigate("/");
  };
  const create = useMutation({
    mutationFn: () => apiPost<CompanyOut>("/companies", { name }),
    onSuccess: async (c) => {
      toast.success(`${c.name} created`);
      setName("");
      await refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const archive = useMutation({
    mutationFn: (c: CompanyOut) => apiPatch<CompanyOut>(`/companies/${c.id}`, { archived: !c.archived }),
    onSuccess: async (c) => {
      toast.success(c.archived ? `${c.name} archived — its data is kept` : `${c.name} restored`);
      if (c.archived && getCompanyId() === c.id) selectCompany("");
      setArchiving(null);
      await refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Signed in as {me.data?.email}</p>
        <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Your companies</h1>
        <p className="mt-2 text-sm text-muted-foreground">Each company keeps its own stock, bills, customers, expenses, reports and team. Pick one to open it.</p>
      </div>

      {acc && (
        <div
          className={cn("flex items-start gap-3 rounded-xl border p-4",
            acc.entitled ? "border-emerald-500/30 bg-emerald-500/10" : "border-amber-500/30 bg-amber-500/10")}
          data-testid="account-status-banner"
        >
          {acc.is_platform_owner ? <Crown className="mt-0.5 size-5 text-amber-300" /> : <Sparkles className="mt-0.5 size-5 text-emerald-300" />}
          <div className="text-sm">
            {acc.is_platform_owner ? (
              <p><b>Platform owner account</b> — complimentary forever, all features, never counted as revenue.</p>
            ) : acc.entitled && billing?.kind === "trial" ? (
              <p data-testid="account-trial-text"><b>Free trial</b> — {timeLeft(billing.expires_at)}, ends {billing.expires_at ? new Date(billing.expires_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : ""}. <Link to="/billing" className="underline">Choose a plan</Link> any time.</p>
            ) : acc.entitled && billing?.kind === "paid" ? (
              <p><b>{billing.plan_name} plan</b> — valid until {billing.expires_at?.slice(0, 10)}. <Link to="/billing" className="underline">Billing</Link></p>
            ) : acc.entitled ? (
              <p><b>Complimentary access</b>{acc.entitlement.note ? ` — ${acc.entitlement.note}` : ""}</p>
            ) : billing && billing.kind !== "none" ? (
              <p data-testid="account-expired-text"><b>Your {billing.kind === "trial" ? "free trial" : "plan"} has ended.</b> Your data is safe. <Link to="/billing" className="underline">Choose a plan</Link> to open your companies again.</p>
            ) : acc.status === "suspended" ? (
              <p><b>Your account is suspended.</b> Please contact support.</p>
            ) : (
              <p><b>No plan yet.</b> {billing?.trial_available ? "Start your free trial on the Billing page" : "Choose a plan on the Billing page"} to create companies. <Link to="/billing" className="underline" data-testid="account-billing-link">Go to Billing</Link>. If a company admin added you to their team, it appears below.</p>
            )}
          </div>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2" data-testid="companies-list">
        {companies.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {!companies.isLoading && list.length === 0 && (
          <p className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground md:col-span-2" data-testid="companies-empty">
            No companies yet. {acc?.entitled ? "Create your first one below." : `To join a team, ask its admin to add ${me.data?.email ?? "your email"} in Settings → Team.`}
          </p>
        )}
        {list.map((c) => (
          <div key={c.id} className={cn("flex flex-col gap-3 rounded-xl border bg-card p-5 transition-colors duration-150", c.usable ? "border-border hover:border-primary/50" : "border-border/60 opacity-70")} data-testid={`company-card-${c.id}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 place-items-center rounded-md bg-primary/15"><Building2 className="size-4 text-primary" /></span>
                <div>
                  <p className="font-heading text-lg font-semibold leading-tight">{c.name}</p>
                  <p className="text-xs text-muted-foreground">{c.is_mine ? "Your company" : "Team member"} · {c.role}</p>
                </div>
              </div>
              {c.archived && <span className="rounded border border-border px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">archived</span>}
            </div>
            <div className="flex gap-2">
              <Button size="sm" disabled={!c.usable} onClick={() => open(c)} data-testid={`open-company-${c.id}`}>Open</Button>
              {c.is_mine && (
                <Button size="sm" variant="ghost" onClick={() => (c.archived ? archive.mutate(c) : setArchiving(c))} data-testid={`archive-company-${c.id}`}>
                  {c.archived ? <><ArchiveRestore className="size-4" /> Restore</> : <><Archive className="size-4" /> Archive</>}
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>

      {demo && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-sky-500/30 bg-sky-500/10 p-4" data-testid="demo-company-card">
          <Eye className="size-5 text-sky-300" />
          <p className="flex-1 text-sm"><b>{demo.name}</b> — a read-only sample shop to explore every feature. Nothing you do there changes real data.</p>
          <Button size="sm" variant="secondary" onClick={() => open(demo)} data-testid="open-demo-company">Explore demo</Button>
          <Link to="/billing" className={buttonVariants({ size: "sm", variant: "ghost" })}>Billing</Link>
        </div>
      )}

      {acc?.entitled && (
        <form
          className="flex flex-wrap items-end gap-2 rounded-xl border border-dashed border-border bg-card/50 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim().length >= 2) create.mutate();
          }}
          data-testid="create-company-form"
        >
          <div className="min-w-[240px] flex-1 space-y-1.5">
            <p className="text-sm font-medium">New company</p>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. ABC Interiors" data-testid="new-company-name-input" />
          </div>
          <Button type="submit" disabled={create.isPending || name.trim().length < 2} data-testid="create-company-button">
            <Plus className="size-4" /> Create company
          </Button>
        </form>
      )}

      <AccountDeleteCard />

      <ConfirmDialog
        open={!!archiving}
        onOpenChange={(o) => !o && setArchiving(null)}
        title={`Archive ${archiving?.name ?? ""}?`}
        description="Nobody can open it until you restore it. All its data is kept."
        confirmLabel="Archive"
        onConfirm={() => archiving && archive.mutate(archiving)}
        pending={archive.isPending}
      />
    </div>
  );
}

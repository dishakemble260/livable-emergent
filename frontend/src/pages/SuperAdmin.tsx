import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Crown, Download, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { apiDownload, apiGet, apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { queryClient } from "@/lib/queryClient";
import { inr } from "@/lib/razorpay";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { GoogleOnlyLogin, LoginResetPlan, AuditRow, PlatformConfig, SaAccountDetail, SaAccountRow, SaOverview, SaPaymentRow } from "@/lib/types";
import { apiPut } from "@/lib/api";
import { cn } from "@/lib/utils";

const PRESETS = [
  { id: "today", label: "Today" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "year", label: "This year" },
  { id: "custom", label: "Custom" },
] as const;

const ENT_TONE: Record<string, string> = {
  complimentary: "border-emerald-500/40 text-emerald-300",
  none: "border-amber-500/40 text-amber-300",
};

export default function SuperAdmin() {
  const me = useMe();
  const [preset, setPreset] = useState<(typeof PRESETS)[number]["id"]>("month");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState("");
  const isSuper = me.data?.platform_role === "superadmin";
  const range = preset === "custom" ? `&date_from=${from}&date_to=${to}` : "";
  const overview = useQuery({
    queryKey: ["sa", "overview", preset, from, to],
    queryFn: () => apiGet<SaOverview>(`/superadmin/overview?preset=${preset}${range}`),
    enabled: isSuper && (preset !== "custom" || (!!from && !!to)),
  });
  const accounts = useQuery({ queryKey: ["sa", "accounts", q], queryFn: () => apiGet<SaAccountRow[]>(`/superadmin/accounts?q=${encodeURIComponent(q)}`), enabled: isSuper });
  const audit = useQuery({ queryKey: ["sa", "audit"], queryFn: () => apiGet<AuditRow[]>("/superadmin/audit"), enabled: isSuper });

  if (me.data && !isSuper)
    return <p className="rounded-xl border border-border bg-card p-8 text-center text-muted-foreground" data-testid="superadmin-denied">Super Admin only.</p>;

  const o = overview.data;
  const tiles = o
    ? [
        { id: "customers", label: "Registered customers", v: o.customers },
        { id: "entitled", label: "With access", v: o.entitled },
        { id: "complimentary", label: "Complimentary", v: o.complimentary },
        { id: "not-activated", label: "Not activated", v: o.not_activated },
        { id: "suspended", label: "Suspended", v: o.suspended },
        { id: "companies", label: "Active companies", v: o.companies_active },
        { id: "users", label: "Users (all companies)", v: o.users_total },
        { id: "new-registrations", label: "New registrations", v: o.new_registrations },
        { id: "new-companies", label: "New companies", v: o.new_companies },
        { id: "active-trials", label: "Active trials", v: o.active_trials },
        { id: "active-paid", label: "Active paid", v: o.active_paid },
        { id: "expired", label: "Expired", v: o.expired },
        { id: "collections", label: "Collections (incl. GST)", v: inr(o.collections) },
        { id: "revenue", label: "Revenue (before GST)", v: inr(o.revenue_total) },
        { id: "gst", label: "GST collected", v: inr(o.gst_collected) },
        ...Object.entries(o.revenue_by_plan).map(([k, v]) => ({ id: `plan-${k.toLowerCase()}`, label: `${k} revenue`, v: inr(v) })),
        { id: "pending", label: "Pending payments", v: o.pending_payments },
        { id: "failed", label: "Failed payments", v: o.failed_payments },
        { id: "refunded", label: "Refunds", v: `${o.refunded_payments} · ${inr(o.refunded_amount)}` },
        { id: "renewal-rate", label: "Renewal rate", v: `${o.renewal_rate}%` },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 font-mono text-xs uppercase tracking-widest text-amber-300"><Crown className="size-3.5" /> Platform owner</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Super Admin</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Every subscriber, their companies and access. Revenue, plans and payments arrive with Stage 2.</p>
        </div>
      </div>

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview" data-testid="sa-tab-overview">Overview</TabsTrigger>
          <TabsTrigger value="customers" data-testid="sa-tab-customers">Customers</TabsTrigger>
          <TabsTrigger value="payments" data-testid="sa-tab-payments">Payments</TabsTrigger>
          <TabsTrigger value="config" data-testid="sa-tab-config">Plans &amp; settings</TabsTrigger>
          <TabsTrigger value="audit" data-testid="sa-tab-audit">Audit log</TabsTrigger>
          <TabsTrigger value="logins" data-testid="sa-tab-logins">Logins</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {PRESETS.map((p) => (
              <Button key={p.id} size="sm" variant={preset === p.id ? "default" : "secondary"} onClick={() => setPreset(p.id)} data-testid={`sa-preset-${p.id}`}>{p.label}</Button>
            ))}
            {preset === "custom" && (
              <>
                <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-[150px] font-mono" data-testid="sa-date-from" />
                <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-[150px] font-mono" data-testid="sa-date-to" />
              </>
            )}
            {o && <span className="font-mono text-xs text-muted-foreground" data-testid="sa-range">{o.date_from} → {o.date_to}</span>}
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            {tiles.map((t) => (
              <div key={t.id} className="rounded-xl border border-border bg-card p-4" data-testid={`sa-tile-${t.id}`}>
                <p className="text-xs text-muted-foreground">{t.label}</p>
                <p className="mt-1 font-mono text-2xl tabular-nums" data-testid={`sa-tile-${t.id}-value`}>{t.v}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Registrations, companies, revenue, payments and refunds follow the date filter; customer and plan counts are today's totals. Your complimentary owner account is never counted as revenue.</p>
        </TabsContent>

        <TabsContent value="customers" className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[260px] flex-1">
              <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" className="pl-8" data-testid="sa-search-input" />
            </div>
            <Button variant="outline" onClick={() => apiDownload("/superadmin/accounts/export", "customers.xlsx").catch((e) => toast.error(errorMessage(e)))} data-testid="sa-export-button">
              <Download className="size-4" /> Export Excel
            </Button>
          </div>
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <Table data-testid="sa-accounts-table">
              <TableHeader>
                <TableRow className="bg-muted/60 hover:bg-muted/60">
                  <TableHead>Customer</TableHead>
                  <TableHead>Access</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Companies</TableHead>
                  <TableHead className="text-right">Users</TableHead>
                  <TableHead>Registered</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(accounts.data ?? []).map((a) => (
                  <TableRow key={a.id} onClick={() => setOpenId(a.id)} className="cursor-pointer even:bg-muted/30" data-testid={`sa-account-row-${a.id}`}>
                    <TableCell>
                      <div className="font-medium">{a.name || "—"} {a.is_platform_owner && <Crown className="ml-1 inline size-3.5 text-amber-300" />}</div>
                      <div className="text-xs text-muted-foreground">{a.owner_email}</div>
                    </TableCell>
                    <TableCell><span className={cn("rounded border px-1.5 py-0.5 text-xs", ENT_TONE[a.entitlement] ?? "border-border")}>{a.entitlement === "none" ? "not activated" : a.entitlement}</span></TableCell>
                    <TableCell className={a.status === "suspended" ? "text-red-400" : ""}>{a.status}</TableCell>
                    <TableCell className="text-right font-mono">{a.companies}</TableCell>
                    <TableCell className="text-right font-mono">{a.users}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{a.created_at.slice(0, 10)}</TableCell>
                  </TableRow>
                ))}
                {accounts.data?.length === 0 && <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">No customers match.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="payments" className="mt-4"><PaymentsTab /></TabsContent>
        <TabsContent value="logins" className="mt-4"><LoginsTab /></TabsContent>
        <TabsContent value="config" className="mt-4"><ConfigTab /></TabsContent>

        <TabsContent value="audit" className="mt-4">
          <AuditTable rows={audit.data ?? []} testid="sa-audit-table" />
        </TabsContent>
      </Tabs>

      <AccountSheet id={openId} onClose={() => setOpenId("")} />
    </div>
  );
}

function PaymentsTab() {
  const [status, setStatus] = useState("all");
  const q = useQuery({ queryKey: ["sa", "payments", status], queryFn: () => apiGet<SaPaymentRow[]>(`/superadmin/payments?status=${status === "all" ? "" : status}`) });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={status} onValueChange={(v: string) => setStatus(v)}>
          <SelectTrigger className="w-[160px]" data-testid="sa-payments-status"><SelectValue /></SelectTrigger>
          <SelectContent>
            {["all", "paid", "created", "failed", "cancelled", "refunded"].map((s) => <SelectItem key={s} value={s}>{s === "created" ? "pending" : s}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button variant="outline" className="ml-auto" onClick={() => apiDownload("/superadmin/payments/export", "subscription-payments.xlsx").catch((e) => toast.error(errorMessage(e)))} data-testid="sa-payments-export"><Download className="size-4" /> Export Excel</Button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <Table data-testid="sa-payments-table">
          <TableHeader>
            <TableRow className="bg-muted/60 hover:bg-muted/60">
              <TableHead>Customer</TableHead><TableHead>Plan</TableHead><TableHead className="text-right">Amount</TableHead><TableHead className="text-right">GST</TableHead>
              <TableHead className="text-right">Total</TableHead><TableHead>Paid</TableHead><TableHead>Valid until</TableHead><TableHead>Transaction</TableHead><TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {q.data?.length === 0 && <TableRow><TableCell colSpan={9} className="py-8 text-center text-muted-foreground">No payments.</TableCell></TableRow>}
            {(q.data ?? []).map((p) => (
              <TableRow key={p.id} className="even:bg-muted/30" data-testid={`sa-payment-${p.id}`}>
                <TableCell><div className="font-medium">{p.account_name}</div><div className="text-xs text-muted-foreground">{p.owner_email} · {p.companies}</div></TableCell>
                <TableCell>{p.plan_name}<div className="text-xs text-muted-foreground">{p.renewal}</div></TableCell>
                <TableCell className="text-right font-mono">{inr(p.base)}</TableCell>
                <TableCell className="text-right font-mono">{inr(p.gst)}</TableCell>
                <TableCell className="text-right font-mono">{inr(p.total)}</TableCell>
                <TableCell className="font-mono text-xs">{(p.paid_at || p.created_at).slice(0, 10)}</TableCell>
                <TableCell className="font-mono text-xs">{p.period_end.slice(0, 10)}</TableCell>
                <TableCell className="font-mono text-[11px] text-muted-foreground">{p.razorpay_payment_id || p.razorpay_order_id}</TableCell>
                <TableCell>{p.status === "created" ? "pending" : p.status}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function ConfigTab() {
  const q = useQuery({ queryKey: ["sa", "config"], queryFn: () => apiGet<PlatformConfig>("/superadmin/config") });
  const [draft, setDraft] = useState<PlatformConfig | null>(null);
  const c = draft ?? q.data;
  const save = useMutation({
    mutationFn: (body: PlatformConfig) => apiPut<PlatformConfig>("/superadmin/config", body),
    onSuccess: async () => {
      toast.success("Platform settings saved");
      setDraft(null);
      await queryClient.invalidateQueries({ queryKey: ["sa"] });
      await queryClient.invalidateQueries({ queryKey: ["public-config"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (!c) return <p className="text-muted-foreground">Loading…</p>;
  const set = (patch: Partial<PlatformConfig>) => setDraft({ ...c, ...patch });
  const num = (v: string) => (v === "" ? 0 : Number(v));
  const field = (k: keyof PlatformConfig, label: string, type = "text") => (
    <label className="space-y-1 text-sm">
      <span className="text-xs text-muted-foreground">{label}</span>
      <Input type={type} value={String(c[k])} onChange={(e) => set({ [k]: type === "number" ? num(e.target.value) : e.target.value } as Partial<PlatformConfig>)} data-testid={`sa-config-${k}`} />
    </label>
  );
  return (
    <div className="space-y-5">
      <div className="grid gap-3 md:grid-cols-3">
        {c.plans.map((p, i) => (
          <div key={p.id} className="space-y-2 rounded-xl border border-border bg-card p-4" data-testid={`sa-config-plan-${p.id}`}>
            <Input value={p.name} onChange={(e) => set({ plans: c.plans.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-muted-foreground">Price (₹, before GST)<Input type="number" value={p.price} onChange={(e) => set({ plans: c.plans.map((x, j) => (j === i ? { ...x, price: num(e.target.value) } : x)) })} data-testid={`sa-config-plan-${p.id}-price`} /></label>
              <label className="text-xs text-muted-foreground">Days<Input type="number" value={p.days} onChange={(e) => set({ plans: c.plans.map((x, j) => (j === i ? { ...x, days: num(e.target.value) } : x)) })} /></label>
            </div>
          </div>
        ))}
      </div>
      <div className="grid gap-3 rounded-xl border border-border bg-card p-4 md:grid-cols-4">
        {field("gst_pct", "GST %", "number")}{field("trial_days", "Free trial days", "number")}{field("grace_days", "Grace days after expiry", "number")}{field("sac", "SAC code")}
        {field("seller_name", "Your business name (on invoices)")}{field("seller_gstin", "Your GSTIN")}{field("seller_state", "Your state")}{field("seller_address", "Your address")}
        {field("support_email", "Support email")}{field("support_phone", "Support phone / WhatsApp")}
      </div>
      <Button onClick={() => save.mutate(c)} disabled={!draft || save.isPending} data-testid="sa-config-save">Save platform settings</Button>
    </div>
  );
}

function AuditTable({ rows, testid }: { rows: AuditRow[]; testid: string }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <Table data-testid={testid}>
        <TableHeader>
          <TableRow className="bg-muted/60 hover:bg-muted/60">
            <TableHead>When</TableHead>
            <TableHead>Who</TableHead>
            <TableHead>Action</TableHead>
            <TableHead>Detail</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && <TableRow><TableCell colSpan={4} className="py-6 text-center text-muted-foreground">Nothing recorded yet.</TableCell></TableRow>}
          {rows.map((r) => (
            <TableRow key={r.id} className="even:bg-muted/30">
              <TableCell className="font-mono text-xs">{r.at.slice(0, 16).replace("T", " ")}</TableCell>
              <TableCell className="text-xs">{r.actor_email}</TableCell>
              <TableCell className="font-mono text-xs">{r.action}</TableCell>
              <TableCell className="text-xs text-muted-foreground">{r.detail}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function AccountSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const [note, setNote] = useState("");
  const [planId, setPlanId] = useState("monthly");
  const [days, setDays] = useState("7");
  const detail = useQuery({ queryKey: ["sa", "account", id], queryFn: () => apiGet<SaAccountDetail>(`/superadmin/accounts/${id}`), enabled: !!id });
  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body: object }) => apiPost<SaAccountRow>(`/superadmin/accounts/${id}/${path}`, body),
    onSuccess: async () => {
      toast.success("Saved");
      setNote("");
      await queryClient.invalidateQueries({ queryKey: ["sa"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const d = detail.data;
  const a = d?.account;
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl" data-testid="sa-account-sheet">
        <SheetHeader>
          <SheetTitle className="font-heading text-xl">{a?.name || "Customer"}</SheetTitle>
          <SheetDescription>{a?.owner_email}</SheetDescription>
        </SheetHeader>
        {d && a && (
          <div className="space-y-5 px-4 pb-6">
            <div className="grid grid-cols-3 gap-2 text-sm">
              <div className="rounded-lg border border-border p-3"><p className="text-xs text-muted-foreground">Access</p><p data-testid="sa-detail-entitlement">{a.entitlement}</p></div>
              <div className="rounded-lg border border-border p-3"><p className="text-xs text-muted-foreground">Status</p><p data-testid="sa-detail-status">{a.status}</p></div>
              <div className="rounded-lg border border-border p-3"><p className="text-xs text-muted-foreground">Users</p><p className="font-mono">{a.users}</p></div>
            </div>
            {d.entitlement.note && <p className="text-xs text-muted-foreground">Note: {d.entitlement.note} {d.entitlement.granted_by && `· by ${d.entitlement.granted_by}`}</p>}

            {!a.is_platform_owner ? (
              <div className="space-y-2 rounded-lg border border-border p-3">
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Note or reason (kept in the audit log)" data-testid="sa-action-note" />
                <div className="flex flex-wrap gap-2">
                  {a.entitlement !== "complimentary" ? (
                    <Button size="sm" onClick={() => act.mutate({ path: "entitlement", body: { kind: "complimentary", note } })} disabled={act.isPending} data-testid="sa-grant-complimentary">Give complimentary access</Button>
                  ) : (
                    <Button size="sm" variant="secondary" onClick={() => act.mutate({ path: "entitlement", body: { kind: "none", note } })} disabled={act.isPending} data-testid="sa-remove-access">Remove access</Button>
                  )}
                  {a.status === "active" ? (
                    <Button size="sm" variant="destructive" onClick={() => act.mutate({ path: "status", body: { status: "suspended", reason: note } })} disabled={act.isPending} data-testid="sa-suspend">Suspend</Button>
                  ) : (
                    <Button size="sm" variant="secondary" onClick={() => act.mutate({ path: "status", body: { status: "active", reason: note } })} disabled={act.isPending} data-testid="sa-reactivate">Reactivate</Button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2">
                  <Select value={planId} onValueChange={(v: string) => setPlanId(v)}>
                    <SelectTrigger size="sm" className="w-[130px]" data-testid="sa-assign-plan-select"><SelectValue /></SelectTrigger>
                    <SelectContent>{["monthly", "quarterly", "yearly"].map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                  </Select>
                  <Button size="sm" variant="secondary" onClick={() => act.mutate({ path: "plan", body: { plan_id: planId, note } })} disabled={act.isPending} data-testid="sa-assign-plan">Assign plan (no payment)</Button>
                  <Input value={days} onChange={(e) => setDays(e.target.value)} className="h-8 w-16 font-mono" data-testid="sa-extend-days" />
                  <Button size="sm" variant="secondary" onClick={() => act.mutate({ path: "extend", body: { days: Number(days), note } })} disabled={act.isPending || !(Number(days) > 0)} data-testid="sa-extend">Extend days</Button>
                </div>
                <p className="text-xs text-muted-foreground">Removing access or suspending never deletes the customer's data. Manually assigned plans are not counted as revenue.</p>
              </div>
            ) : (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200" data-testid="sa-owner-note">Your own account: complimentary forever, can't be suspended, never counted as revenue.</p>
            )}

            <div>
              <p className="mb-2 text-sm font-medium">Companies</p>
              <div className="divide-y divide-border rounded-lg border border-border">
                {d.companies.length === 0 && <p className="p-3 text-sm text-muted-foreground">No companies yet.</p>}
                {d.companies.map((c) => (
                  <div key={c.id} className="flex justify-between p-3 text-sm" data-testid={`sa-detail-company-${c.id}`}>
                    <span>{c.name} {c.archived && <span className="text-xs text-muted-foreground">(archived)</span>}</span>
                    <span className="font-mono text-xs text-muted-foreground">{c.members} users</span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">Activity</p>
              <AuditTable rows={d.audit} testid="sa-detail-audit" />
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function LoginsTab() {
  const [email, setEmail] = useState("");
  const [confirm, setConfirm] = useState("");
  const [plan, setPlan] = useState<LoginResetPlan | null>(null);
  const google = useQuery({ queryKey: ["sa", "google-only"], queryFn: () => apiGet<GoogleOnlyLogin[]>("/superadmin/logins/google-only") });
  const check = useMutation({
    mutationFn: (e: string) => apiGet<LoginResetPlan>(`/superadmin/logins/reset-plan?email=${encodeURIComponent(e.trim())}`),
    onSuccess: (p) => { setPlan(p); setConfirm(""); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const reset = useMutation({
    mutationFn: () => apiPost<LoginResetPlan>("/superadmin/logins/reset", { email: plan?.email ?? "", confirm }),
    onSuccess: (p) => {
      setPlan(p);
      toast.success(`${p.email} removed — it can sign up again from scratch`);
      void queryClient.invalidateQueries({ queryKey: ["sa"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const nothing = plan && !plan.clerk_logins.length && !plan.app_users && !plan.accounts.length;
  return (
    <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
      <div className="space-y-3 rounded-xl border border-border bg-card p-4" data-testid="sa-reset-card">
        <div>
          <h3 className="font-semibold">Reset a test login</h3>
          <p className="text-sm text-muted-foreground">Removes one email's login, its own companies with all their data, its staff seats and its trial record, so it can sign up fresh. Your own owner login, the main company and paid accounts are protected.</p>
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (email.trim()) check.mutate(email); }}>
          <Input type="email" placeholder="email@example.com" value={email} onChange={(e) => { setEmail(e.target.value); setPlan(null); }} data-testid="sa-reset-email" />
          <Button type="submit" variant="outline" disabled={check.isPending} data-testid="sa-reset-check">Check</Button>
        </form>
        {plan && (
          <div className="space-y-2 rounded-lg bg-muted/40 p-3 text-sm" data-testid="sa-reset-plan">
            {plan.done && <p className="font-medium text-emerald-400" data-testid="sa-reset-done">Done — {plan.email} can now sign up again with a fresh workspace.</p>}
            {nothing && !plan.done && <p data-testid="sa-reset-nothing">Nothing is registered with {plan.email}. It can sign up now.</p>}
            {!nothing && (
              <ul className="space-y-1" data-testid="sa-reset-summary">
                <li>Sign-in logins: <b>{plan.clerk_logins.length}</b> {plan.clerk_logins.map((l) => `(${l.methods.join(" + ") || "no method"})`).join(" ")}</li>
                <li>Companies owned: <b>{plan.companies.length}</b>{plan.companies.map((c) => ` · ${c.name} (${c.records} records)`).join("")}</li>
                <li>Staff seats in other companies: <b>{plan.other_memberships}</b></li>
                <li>Free trial already used: <b>{plan.trial_registered ? "yes" : "no"}</b></li>
              </ul>
            )}
            {plan.blocked && <p className="text-destructive" data-testid="sa-reset-blocked">{plan.blocked}</p>}
            {!plan.blocked && !nothing && !plan.done && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Input className="w-40" placeholder="Type RESET" value={confirm} onChange={(e) => setConfirm(e.target.value)} data-testid="sa-reset-confirm" />
                <Button variant="destructive" disabled={confirm !== "RESET" || reset.isPending} onClick={() => reset.mutate()} data-testid="sa-reset-submit">Remove permanently</Button>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="space-y-2 rounded-xl border border-border bg-card p-4" data-testid="sa-google-only">
        <h3 className="font-semibold">Old Google-only logins</h3>
        <p className="text-sm text-muted-foreground">These were created with Google and have no password, so they can't sign in any more. Reset them, or ask the person to use "Forgot password" after you reset.</p>
        {google.isError && <p className="text-sm text-destructive">{errorMessage(google.error)}</p>}
        {google.data?.length === 0 && <p className="text-sm text-muted-foreground" data-testid="sa-google-only-empty">None — every login has a password.</p>}
        {(google.data ?? []).map((g) => (
          <button key={g.clerk_user_id} type="button" className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted"
            onClick={() => { setEmail(g.email); check.mutate(g.email); }} data-testid={`sa-google-only-${g.clerk_user_id}`}>
            <span>{g.email || g.clerk_user_id}</span><span className="text-xs text-muted-foreground">Check →</span>
          </button>
        ))}
      </div>
    </div>
  );
}

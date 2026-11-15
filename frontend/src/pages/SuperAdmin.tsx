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
import type { AuditRow, SaAccountDetail, SaAccountRow, SaOverview } from "@/lib/types";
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
          <TabsTrigger value="audit" data-testid="sa-tab-audit">Audit log</TabsTrigger>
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
          <p className="text-xs text-muted-foreground">"New registrations" and "New companies" follow the date filter; the other numbers are today's totals.</p>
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

        <TabsContent value="audit" className="mt-4">
          <AuditTable rows={audit.data ?? []} testid="sa-audit-table" />
        </TabsContent>
      </Tabs>

      <AccountSheet id={openId} onClose={() => setOpenId("")} />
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
                <p className="text-xs text-muted-foreground">Removing access or suspending never deletes the customer's data.</p>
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

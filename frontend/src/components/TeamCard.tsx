import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, KeyRound, MessageCircle, Trash2, UserCog, UserPlus, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { queryClient } from "@/lib/queryClient";
import { waPhone } from "@/pages/OrderBill";
import type { CompanyRole, InviteOut, MemberOut, OkResult, PermCatalog } from "@/lib/types";
import { cn } from "@/lib/utils";

const ROLES: CompanyRole[] = ["admin", "accountant", "staff"];
const ROLE_HELP: Record<string, string> = {
  admin: "Everything in this company, including team, costs, P&L, GST and settings",
  accountant: "Costs, expenses, P&L, GST, purchases and change history — plus day-to-day billing",
  staff: "Bills, payments, deliveries, sales, services, customers, day close — no costs or profit",
};

const inviteLink = (token: string) => `${window.location.origin}/invite/${token}`;
function whatsappInvite(inv: InviteOut): string {
  const text = `Hi ${inv.name}, you're invited to join ${inv.company_name} on Bill2Stock as ${inv.role}. Open this link to sign in and join (valid 7 days):\n${inviteLink(inv.token)}`;
  return `https://wa.me/${waPhone(inv.phone)}?text=${encodeURIComponent(text)}`;
}

function RoleSelect({ value, onChange, testid, disabled }: { value: CompanyRole; onChange: (r: CompanyRole) => void; testid: string; disabled?: boolean }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as CompanyRole)} disabled={disabled}>
      <SelectTrigger size="sm" className="w-[124px]" data-testid={testid}><SelectValue /></SelectTrigger>
      <SelectContent>
        {ROLES.map((r) => (
          <SelectItem key={r} value={r} data-testid={`${testid}-${r}`}>{r}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const refreshTeam = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["company-members"] }), queryClient.invalidateQueries({ queryKey: ["company-invites"] })]);

/** Settings → Team for the selected company (company admin only). */
export function TeamCard() {
  const me = useMe();
  const members = useQuery({ queryKey: ["company-members"], queryFn: () => apiGet<MemberOut[]>("/company/members") });
  const invites = useQuery({ queryKey: ["company-invites"], queryFn: () => apiGet<InviteOut[]>("/company/invites") });
  const catalog = useQuery({ queryKey: ["perm-catalog"], queryFn: () => apiGet<PermCatalog>("/permissions"), staleTime: 300_000 });
  const [inv, setInv] = useState({ name: "", phone: "", role: "staff" as CompanyRole });
  const [email, setEmail] = useState("");
  const [emailRole, setEmailRole] = useState<CompanyRole>("staff");
  const [permsFor, setPermsFor] = useState<MemberOut | null>(null);

  const invite = useMutation({
    mutationFn: () => apiPost<InviteOut>("/company/invites", inv),
    onSuccess: async (i) => {
      toast.success(`Invite ready for ${i.name} — sending on WhatsApp`);
      setInv({ name: "", phone: "", role: "staff" });
      window.open(whatsappInvite(i), "_blank", "noopener");
      await refreshTeam();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const revoke = useMutation({
    mutationFn: (token: string) => apiDelete<OkResult>(`/company/invites/${token}`),
    onSuccess: async () => {
      toast.success("Invite link cancelled");
      await refreshTeam();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const add = useMutation({
    mutationFn: () => apiPost<MemberOut>("/company/members", { email: email.trim(), role: emailRole }),
    onSuccess: async (m) => {
      toast.success(`${m.email} added as ${m.role}`);
      setEmail("");
      await refreshTeam();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const change = useMutation({
    mutationFn: ({ id, role, perms }: { id: string; role: CompanyRole; perms?: string[] | null }) =>
      apiPatch<MemberOut>(`/company/members/${id}`, { role, perms: perms ?? null }),
    onSuccess: async (m) => {
      toast.success(`${m.email || m.name} updated · ${m.role}${m.custom_perms ? " (custom)" : ""}`);
      setPermsFor(null);
      await refreshTeam();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiDelete<OkResult>(`/company/members/${id}`),
    onSuccess: async () => {
      toast.success("Removed from this company");
      await refreshTeam();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const pending = (invites.data ?? []).filter((i) => i.status === "pending");
  const phoneOk = inv.phone.replace(/\D/g, "").length >= 10;

  return (
    <div className="h-fit space-y-5 rounded-xl border border-border bg-card p-6" data-testid="team-card">
      <div className="flex items-start gap-3">
        <UserCog className="mt-1 size-5 text-primary" />
        <div>
          <h2 className="font-heading text-xl font-semibold">Team</h2>
          <p className="text-sm text-muted-foreground">Invite people by WhatsApp. They open the link, sign in with Google or email, and join this company.</p>
        </div>
      </div>

      <form
        className="space-y-2 rounded-lg border border-border/70 bg-background/40 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (inv.name.trim() && phoneOk) invite.mutate();
        }}
        data-testid="invite-form"
      >
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Invite on WhatsApp</p>
        <div className="flex flex-wrap gap-2">
          <Input value={inv.name} onChange={(e) => setInv({ ...inv, name: e.target.value })} placeholder="Name" className="min-w-[130px] flex-1" data-testid="invite-name-input" />
          <Input value={inv.phone} onChange={(e) => setInv({ ...inv, phone: e.target.value })} placeholder="Mobile number" inputMode="tel" className="min-w-[140px] flex-1" data-testid="invite-phone-input" />
          <RoleSelect value={inv.role} onChange={(role) => setInv({ ...inv, role })} testid="invite-role" />
          <Button type="submit" size="sm" className="bg-[#25D366] text-black transition-colors duration-150 hover:bg-[#1ebe5a]" disabled={invite.isPending || !inv.name.trim() || !phoneOk} data-testid="invite-send-button">
            <MessageCircle className="size-4" /> Send invite
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">{ROLE_HELP[inv.role]}</p>
      </form>

      {pending.length > 0 && (
        <div className="space-y-1.5" data-testid="pending-invites">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Waiting to join</p>
          {pending.map((i) => (
            <div key={i.token} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed border-border px-3 py-2" data-testid={`invite-row-${i.phone}`}>
              <div className="min-w-0 text-sm">
                <span className="font-medium">{i.name}</span> <span className="font-mono text-xs text-muted-foreground">{i.phone}</span>
                <span className="ml-1.5 text-[11px] uppercase text-muted-foreground">{i.role}</span>
                <p className="text-[11px] text-muted-foreground">Link valid till {new Date(i.expires_at).toLocaleDateString("en-IN")}</p>
              </div>
              <div className="flex items-center gap-1">
                <a href={whatsappInvite(i)} target="_blank" rel="noreferrer" className={buttonVariants({ size: "icon-sm", variant: "ghost" })} title="Send again on WhatsApp" data-testid={`invite-resend-${i.phone}`}>
                  <MessageCircle className="size-4 text-emerald-400" />
                </a>
                <Button size="icon-sm" variant="ghost" title="Copy link" onClick={() => navigator.clipboard.writeText(inviteLink(i.token)).then(() => toast.success("Link copied"))} data-testid={`invite-copy-${i.phone}`}>
                  <Copy className="size-4" />
                </Button>
                <Button size="icon-sm" variant="ghost" title="Cancel invite" onClick={() => revoke.mutate(i.token)} disabled={revoke.isPending} data-testid={`invite-revoke-${i.phone}`}>
                  <X className="size-4 text-red-400" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (email.includes("@")) add.mutate();
        }}
      >
        <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="or add by sign-in email" className="min-w-[180px] flex-1" data-testid="team-add-email-input" />
        <RoleSelect value={emailRole} onChange={setEmailRole} testid="team-add-role" />
        <Button type="submit" size="sm" variant="secondary" disabled={add.isPending || !email.includes("@")} data-testid="team-add-button"><UserPlus className="size-4" /> Add</Button>
      </form>

      {members.isError && <p className="text-sm text-muted-foreground">Team could not be loaded right now.</p>}
      <div className="divide-y divide-border">
        {(members.data ?? []).map((u) => {
          const key = u.email || u.user_id;
          return (
            <div key={u.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-testid={`team-member-${key}`}>
              <div className="min-w-0">
                <p className="truncate font-medium">
                  {u.name || u.email || "Unnamed"}
                  {u.user_id === me.data?.user_id && <span className="ml-1.5 text-xs text-muted-foreground">(you)</span>}
                  {u.is_account_owner && <span className="ml-1.5 text-xs text-amber-300">owner</span>}
                  {u.custom_perms && <span className="ml-1.5 rounded border border-sky-500/40 px-1 text-[10px] text-sky-300" data-testid={`team-custom-${key}`}>custom</span>}
                </p>
                <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                <p className="text-[11px] text-muted-foreground">{u.custom_perms ? `${u.perms.length} permissions picked by hand` : ROLE_HELP[u.role] ?? ""}</p>
              </div>
              {!u.is_account_owner && (
                <div className="flex items-center gap-1">
                  <RoleSelect value={u.role} onChange={(role) => change.mutate({ id: u.user_id, role })} testid={`team-role-select-${key}`} disabled={change.isPending} />
                  {u.role !== "admin" && (
                    <Button size="icon-sm" variant="ghost" title="Permissions" onClick={() => setPermsFor(u)} data-testid={`team-perms-${key}`}>
                      <KeyRound className="size-4" />
                    </Button>
                  )}
                  <Button size="icon-sm" variant="ghost" onClick={() => remove.mutate(u.user_id)} disabled={remove.isPending || u.user_id === me.data?.user_id} data-testid={`team-remove-${key}`} aria-label="Remove">
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {permsFor && catalog.data && (
        <PermsDialog
          member={permsFor}
          catalog={catalog.data}
          pending={change.isPending}
          onClose={() => setPermsFor(null)}
          onSave={(perms) => change.mutate({ id: permsFor.user_id, role: permsFor.role, perms })}
        />
      )}
    </div>
  );
}

function PermsDialog({ member, catalog, pending, onClose, onSave }: { member: MemberOut; catalog: PermCatalog; pending: boolean; onClose: () => void; onSave: (perms: string[] | null) => void }) {
  const [picked, setPicked] = useState<string[]>(member.perms);
  const defaults = catalog.roles[member.role] ?? [];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md" data-testid="perms-dialog">
        <DialogHeader>
          <DialogTitle>Permissions · {member.name || member.email}</DialogTitle>
          <DialogDescription>Everyone can make bills, take payments, record sales and services. Tick the extra things this {member.role} may do.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {catalog.perms.map((p) => (
            <label key={p.key} className={cn("flex cursor-pointer items-center gap-3 rounded-md border border-border px-3 py-2 text-sm transition-colors duration-150 hover:bg-secondary/50")} data-testid={`perm-row-${p.key}`}>
              <Checkbox
                checked={picked.includes(p.key)}
                onCheckedChange={(c) => setPicked((s) => (c ? [...s, p.key] : s.filter((x) => x !== p.key)))}
                data-testid={`perm-check-${p.key}`}
              />
              <span className="flex-1">{p.label}</span>
              {defaults.includes(p.key) && <span className="text-[10px] uppercase text-muted-foreground">{member.role} default</span>}
            </label>
          ))}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => onSave(null)} disabled={pending} data-testid="perms-reset-button">Use {member.role} defaults</Button>
          <Button onClick={() => onSave(picked)} disabled={pending} data-testid="perms-save-button">Save permissions</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

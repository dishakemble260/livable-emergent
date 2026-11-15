import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2, UserCog, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { queryClient } from "@/lib/queryClient";
import type { CompanyRole, MemberOut, OkResult } from "@/lib/types";

const ROLE_HELP: Record<string, string> = {
  admin: "Everything in this company, including costs, profit, P&L, GST and settings",
  staff: "Bills, payments, deliveries, sales, services, customers, day close — no costs or profit",
};

function RoleSelect({ value, onChange, testid, disabled }: { value: CompanyRole; onChange: (r: CompanyRole) => void; testid: string; disabled?: boolean }) {
  return (
    <Select value={value} onValueChange={(v: string) => onChange(v as CompanyRole)} disabled={disabled}>
      <SelectTrigger size="sm" className="w-[110px]" data-testid={testid}><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="admin" data-testid={`${testid}-admin`}>admin</SelectItem>
        <SelectItem value="staff" data-testid={`${testid}-staff`}>staff</SelectItem>
      </SelectContent>
    </Select>
  );
}

/** Settings → Team for the selected company (company admin only). */
export function TeamCard() {
  const me = useMe();
  const members = useQuery({ queryKey: ["company-members"], queryFn: () => apiGet<MemberOut[]>("/company/members") });
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<CompanyRole>("staff");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["company-members"] });
  const add = useMutation({
    mutationFn: () => apiPost<MemberOut>("/company/members", { email: email.trim(), role }),
    onSuccess: async (m) => {
      toast.success(`${m.email} added as ${m.role}`);
      setEmail("");
      await refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const change = useMutation({
    mutationFn: ({ id, r }: { id: string; r: CompanyRole }) => apiPatch<MemberOut>(`/company/members/${id}`, { role: r }),
    onSuccess: async (m) => {
      toast.success(`${m.email} is now ${m.role}`);
      await refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiDelete<OkResult>(`/company/members/${id}`),
    onSuccess: async () => {
      toast.success("Removed from this company");
      await refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="h-fit space-y-4 rounded-xl border border-border bg-card p-6" data-testid="team-card">
      <div className="flex items-start gap-3">
        <UserCog className="mt-1 size-5 text-primary" />
        <div>
          <h2 className="font-heading text-xl font-semibold">Team</h2>
          <p className="text-sm text-muted-foreground">People who can open this company. They sign up first (Google or email), then you add them by that email.</p>
        </div>
      </div>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (email.includes("@")) add.mutate();
        }}
      >
        <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="their sign-in email" className="min-w-[200px] flex-1" data-testid="team-add-email-input" />
        <RoleSelect value={role} onChange={setRole} testid="team-add-role" />
        <Button type="submit" size="sm" disabled={add.isPending || !email.includes("@")} data-testid="team-add-button"><UserPlus className="size-4" /> Add</Button>
      </form>
      {members.isError && <p className="text-sm text-muted-foreground">Team could not be loaded right now.</p>}
      <div className="divide-y divide-border">
        {(members.data ?? []).map((u) => (
          <div key={u.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-testid={`team-member-${u.email || u.user_id}`}>
            <div className="min-w-0">
              <p className="truncate font-medium">
                {u.name || u.email || "Unnamed"}
                {u.user_id === me.data?.user_id && <span className="ml-1.5 text-xs text-muted-foreground">(you)</span>}
                {u.is_account_owner && <span className="ml-1.5 text-xs text-amber-300">owner</span>}
              </p>
              <p className="truncate text-xs text-muted-foreground">{u.email}</p>
              <p className="text-[11px] text-muted-foreground">{ROLE_HELP[u.role] ?? ""}</p>
            </div>
            {!u.is_account_owner && (
              <div className="flex items-center gap-1">
                <RoleSelect value={u.role as CompanyRole} onChange={(r) => change.mutate({ id: u.user_id, r })} testid={`team-role-select-${u.email || u.user_id}`} disabled={change.isPending} />
                <Button size="icon-sm" variant="ghost" onClick={() => remove.mutate(u.user_id)} disabled={remove.isPending || u.user_id === me.data?.user_id} data-testid={`team-remove-${u.email || u.user_id}`} aria-label="Remove">
                  <Trash2 className="size-4" />
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { UserCog } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiGet, apiPatch } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { queryClient } from "@/lib/queryClient";
import type { Member, UsersList } from "@/lib/types";
import { cn } from "@/lib/utils";

const ROLE_HELP: Record<string, string> = {
  owner: "Everything, including costs, profit, P&L, GST and settings",
  staff: "Bills, payments, deliveries, sales, services, customers, day close — no costs or profit",
  pending: "Signed up, waiting for approval — no access",
};

/** Settings → Team: approve new sign-ups as staff and change roles (owner only). */
export function TeamCard() {
  const me = useMe();
  const users = useQuery({ queryKey: ["users"], queryFn: () => apiGet<UsersList>("/users") });
  const [busy, setBusy] = useState("");
  const setRole = useMutation({
    mutationFn: ({ id, role }: { id: string; role: string }) => apiPatch<Member>(`/users/${id}/role`, { role }),
    onMutate: ({ id }) => setBusy(id),
    onSuccess: async (m) => {
      toast.success(`${m.name || m.email} is now ${m.role}`);
      await queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: () => setBusy(""),
  });
  const list = users.data?.users ?? [];
  const pending = list.filter((u) => u.role === "pending").length;

  return (
    <div className="h-fit space-y-4 rounded-xl border border-border bg-card p-6" data-testid="team-card">
      <div className="flex items-start gap-3">
        <UserCog className="mt-1 size-5 text-primary" />
        <div>
          <h2 className="font-heading text-xl font-semibold">Team</h2>
          <p className="text-sm text-muted-foreground">
            Staff sign up on the sign-in page with Google or email, then appear here. Set them to <b>staff</b> to let them in.
          </p>
        </div>
      </div>
      {pending > 0 && (
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200" data-testid="team-pending-count">
          {pending} waiting for approval
        </p>
      )}
      {users.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {users.isError && <p className="text-sm text-muted-foreground">Team could not be loaded right now.</p>}
      <div className="divide-y divide-border">
        {list.map((u) => (
          <div key={u.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-testid={`team-member-${u.email || u.user_id}`}>
            <div className="min-w-0">
              <p className="truncate font-medium">
                {u.name || u.email || "Unnamed"}
                {u.user_id === me.data?.user_id && <span className="ml-1.5 text-xs text-muted-foreground">(you)</span>}
              </p>
              <p className="truncate text-xs text-muted-foreground">{u.email}</p>
              <p className={cn("text-[11px]", u.role === "pending" ? "text-amber-300" : "text-muted-foreground")}>{ROLE_HELP[u.role] ?? ""}</p>
            </div>
            <Select value={u.role} onValueChange={(role: string) => setRole.mutate({ id: u.user_id, role })} disabled={busy === u.user_id}>
              <SelectTrigger size="sm" className="w-[120px]" data-testid={`team-role-select-${u.email || u.user_id}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(users.data?.roles ?? []).map((r) => (
                  <SelectItem key={r} value={r} data-testid={`team-role-option-${r}`}>{r}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
    </div>
  );
}

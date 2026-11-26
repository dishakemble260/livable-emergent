import { useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAuth } from "@clerk/react";
import { toast } from "sonner";
import { Building2, CheckCircle2, ShieldAlert } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { PENDING_INVITE_KEY } from "@/components/AppShell";
import { apiGet, apiPost, setTokenGetter } from "@/lib/api";
import { selectCompany } from "@/lib/company";
import { errorMessage } from "@/lib/format";
import type { InviteAccepted, InvitePublic } from "@/lib/types";

/** /invite/:token — the link sent on WhatsApp. Sign in (or up), then join the company. */
export default function Invite() {
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const { isLoaded, isSignedIn, getToken } = useAuth();
  if (isSignedIn) setTokenGetter(() => getToken());
  const invite = useQuery({ queryKey: ["invite", token], queryFn: () => apiGet<InvitePublic>(`/invites/${token}`), retry: false });

  useEffect(() => {
    if (invite.data?.status === "pending") localStorage.setItem(PENDING_INVITE_KEY, token);
    else if (invite.data || invite.isError) localStorage.removeItem(PENDING_INVITE_KEY);
  }, [invite.data, invite.isError, token]);

  const accept = useMutation({
    mutationFn: () => apiPost<InviteAccepted>(`/invites/${token}/accept`),
    onSuccess: (r) => {
      localStorage.removeItem(PENDING_INVITE_KEY);
      selectCompany(r.company_id);
      toast.success(`You joined ${r.company_name} as ${r.role}`);
      navigate("/", { replace: true });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const decline = () => {
    localStorage.removeItem(PENDING_INVITE_KEY);
    navigate(isSignedIn ? "/companies" : "/welcome", { replace: true });
  };

  const inv = invite.data;
  return (
    <div className="grid-bg grid min-h-screen place-items-center bg-background p-6">
      <div className="w-full max-w-md space-y-5 rounded-2xl border border-border bg-card/90 p-8 shadow-2xl shadow-black/30 backdrop-blur" data-testid="invite-page">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-md bg-primary font-heading text-sm font-bold text-primary-foreground">B2</span>
          <span className="font-heading text-lg font-semibold tracking-tight">Bill2Stock</span>
        </div>
        {invite.isLoading || !isLoaded ? (
          <p className="text-sm text-muted-foreground" data-testid="invite-loading">Checking your invite…</p>
        ) : invite.isError || !inv ? (
          <div className="space-y-3" data-testid="invite-invalid">
            <ShieldAlert className="size-8 text-amber-300" />
            <h1 className="font-heading text-2xl font-semibold">This invite link isn't valid</h1>
            <p className="text-sm text-muted-foreground">Ask the company admin to send you a new link.</p>
            <Link to="/welcome" className={buttonVariants({ variant: "secondary" })} data-testid="invite-home-link">Go to Bill2Stock</Link>
          </div>
        ) : inv.status !== "pending" ? (
          <div className="space-y-3" data-testid="invite-closed">
            <ShieldAlert className="size-8 text-amber-300" />
            <h1 className="font-heading text-2xl font-semibold">This invite is {inv.status}</h1>
            <p className="text-sm text-muted-foreground">Ask {inv.invited_by || "the company admin"} to send you a new link for {inv.company_name}.</p>
            <Button variant="secondary" onClick={decline} data-testid="invite-close-button">Continue</Button>
          </div>
        ) : (
          <div className="space-y-4">
            <Building2 className="size-8 text-sky-300" />
            <div>
              <p className="text-sm text-muted-foreground">Hi {inv.name}, {inv.invited_by || "the admin"} invited you to</p>
              <h1 className="font-heading text-3xl font-semibold tracking-tight" data-testid="invite-company-name">{inv.company_name}</h1>
              <p className="mt-1 text-sm">as <span className="rounded border border-border px-1.5 py-0.5 font-mono text-xs uppercase" data-testid="invite-role">{inv.role}</span></p>
            </div>
            {isSignedIn ? (
              <div className="flex gap-2">
                <Button size="lg" onClick={() => accept.mutate()} disabled={accept.isPending} data-testid="invite-accept-button">
                  <CheckCircle2 className="size-4" /> Join company
                </Button>
                <Button size="lg" variant="ghost" onClick={decline} data-testid="invite-decline-button">Not now</Button>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">Sign in or create your account first — you'll come straight back here to join.</p>
                <div className="flex gap-2">
                  <Link to="/sign-up" className={buttonVariants({ size: "lg" })} data-testid="invite-signup-link">Create account</Link>
                  <Link to="/sign-in" className={buttonVariants({ size: "lg", variant: "secondary" })} data-testid="invite-signin-link">Sign in</Link>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

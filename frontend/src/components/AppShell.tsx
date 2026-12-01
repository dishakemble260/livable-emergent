import { useEffect, useRef } from "react";
import { useState } from "react";
import { NavLink, Navigate, Outlet, useLocation } from "react-router-dom";
import { Menu, X as XIcon } from "lucide-react";
import { UserButton, useAuth } from "@clerk/react";
import { CompanySwitcher } from "@/components/CompanySwitcher";
import { Archive, BarChart3, Boxes, FileSignature, Package, Brain, CalendarCheck, Factory, FileSpreadsheet, FileText, History, Landmark, Receipt, ScanLine, Scissors, Settings2, ShieldAlert, ShoppingCart, Users, Wallet } from "lucide-react";
import { setTokenGetter } from "@/lib/api";
import { useBilling, useCurrentCompany, useMe } from "@/lib/queries";
import { timeLeft } from "@/lib/razorpay";
import { queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";

const NAV: { to: string; label: string; icon: typeof Boxes; testid: string; perm?: string }[] = [
  { to: "/", label: "Stock", icon: Boxes, testid: "nav-stock" },
  { to: "/scan", label: "Scan Bill", icon: ScanLine, testid: "nav-scan", perm: "stock_edit" },
  { to: "/import", label: "Import Excel", icon: FileSpreadsheet, testid: "nav-import", perm: "stock_edit" },
  { to: "/purchase-orders", label: "Purchase", icon: ShoppingCart, testid: "nav-purchase-orders", perm: "purchases" },
  { to: "/sales", label: "Sales", icon: Receipt, testid: "nav-sales" },
  { to: "/quotations", label: "Quotations", icon: FileSignature, testid: "nav-quotations" },
  { to: "/orders", label: "Invoices", icon: FileText, testid: "nav-orders" },
  { to: "/daily", label: "Day Close", icon: CalendarCheck, testid: "nav-daily" },
  { to: "/customers", label: "Customers", icon: Users, testid: "nav-customers" },
  { to: "/assets", label: "Assets", icon: Package, testid: "nav-assets" },
  { to: "/discontinued", label: "Discontinued", icon: Archive, testid: "nav-discontinued" },
  { to: "/services", label: "Services", icon: Scissors, testid: "nav-services" },
  { to: "/manufacturing", label: "Manufacturing", icon: Factory, testid: "nav-manufacturing", perm: "manufacturing" },
  { to: "/expenses", label: "Expenses", icon: Wallet, testid: "nav-expenses", perm: "expenses" },
  { to: "/reports", label: "P&L", icon: BarChart3, testid: "nav-reports", perm: "reports" },
  { to: "/gst", label: "GST", icon: Landmark, testid: "nav-gst", perm: "reports" },
  { to: "/insights", label: "AI Insights", icon: Brain, testid: "nav-insights", perm: "reports" },
  { to: "/history", label: "History", icon: History, testid: "nav-history", perm: "history" },
  { to: "/settings", label: "Settings", icon: Settings2, testid: "nav-settings", perm: "settings" },
];

export const PENDING_INVITE_KEY = "b2s.invite";

export default function AppShell() {
  const { isLoaded, isSignedIn, getToken, userId } = useAuth();
  if (!isLoaded) return <div className="min-h-screen bg-background" data-testid="auth-loading" />;
  if (!isSignedIn) return <Navigate to="/welcome" replace />;
  setTokenGetter(() => getToken()); // before any child query runs
  return <SignedInShell userId={userId ?? ""} />;
}

function SignedInShell({ userId }: { userId: string }) {
  const [menuOpen, setMenuOpen] = useState(false);
  // a different person signed in on this browser → drop every cached response
  const last = useRef(userId);
  useEffect(() => {
    if (last.current !== userId) {
      queryClient.clear();
      last.current = userId;
    }
  }, [userId]);

  const me = useMe();
  const { company, data: companies, isError, isLoading } = useCurrentCompany();
  const { pathname } = useLocation();
  const billing = useBilling();
  const companyFree = ["/companies", "/superadmin", "/billing"].some((p) => pathname.startsWith(p));

  if (me.isError || isError) return <Gate icon={ShieldAlert} title="Couldn't load your account" text="Refresh the page to try again." testid="me-error" />;
  if (!me.data || isLoading) return <div className="min-h-screen bg-background" data-testid="me-loading" />;
  const pendingInvite = localStorage.getItem(PENDING_INVITE_KEY);
  if (pendingInvite) return <Navigate to={`/invite/${pendingInvite}`} replace />;
  if (!companyFree && !company) return <Navigate to="/companies" replace />;

  const role = company?.role;
  const perms = company?.perms ?? [];
  const showNav = !!company && !companyFree;
  return (
    <div className="min-h-screen bg-background" data-role={role ?? "none"} data-perms={perms.join(" ")}>
      <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-xl print:hidden">
        <div className="mx-auto flex max-w-[1600px] items-center gap-4 px-4 py-3 md:px-8">
          <NavLink to="/" className="flex items-center gap-2.5" data-testid="brand-link">
            <span className="grid size-8 place-items-center rounded-md bg-primary font-heading text-sm font-bold text-primary-foreground">B2</span>
            <span className="hidden font-heading text-lg font-semibold tracking-tight xl:inline">Bill2Stock</span>
          </NavLink>
          <CompanySwitcher current={company} companies={companies ?? []} isSuper={me.data.platform_role === "superadmin"} />
          <div className="flex-1 md:hidden" />
          {showNav && (
            <button type="button" className="grid size-9 place-items-center rounded-md border border-border transition-colors duration-150 hover:bg-secondary md:hidden" onClick={() => setMenuOpen((o) => !o)} aria-label="Menu" data-testid="mobile-menu-button">
              {menuOpen ? <XIcon className="size-5" /> : <Menu className="size-5" />}
            </button>
          )}
          <nav className="-mx-1 hidden flex-1 items-center gap-1 overflow-x-auto px-1 md:flex" data-testid="main-nav">
            {(showNav ? NAV : []).filter((n) => !n.perm || perms.includes(n.perm)).map(({ to, label, icon: Icon, testid }) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/"}
                data-testid={testid}
                className={({ isActive }) =>
                  cn(
                    "flex shrink-0 items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors duration-150",
                    isActive ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
                  )
                }
              >
                <Icon className="size-4" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
          {billing.data?.kind === "trial" && billing.data.active && (
            <NavLink to="/billing" className="shrink-0 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-xs text-amber-200 transition-colors duration-150 hover:bg-amber-500/20" data-testid="trial-chip">
              Trial · {timeLeft(billing.data.expires_at)}
            </NavLink>
          )}
          <span className="hidden rounded border border-border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground md:inline" data-testid="current-role-badge">
            {companyFree ? (me.data.platform_role === "superadmin" ? "super admin" : "account") : role}
          </span>
          <div data-testid="user-menu">
            <UserButton />
          </div>
        </div>
        {menuOpen && showNav && (
          <nav className="grid grid-cols-2 gap-1 border-t border-border bg-background/95 p-3 backdrop-blur-xl animate-in fade-in slide-in-from-top-2 sm:grid-cols-3 md:hidden" data-testid="mobile-nav" onClick={() => setMenuOpen(false)}>
            {NAV.filter((n) => !n.perm || perms.includes(n.perm)).map(({ to, label, icon: Icon, testid }) => (
              <NavLink key={to} to={to} end={to === "/"} data-testid={`m-${testid}`}
                className={({ isActive }) => cn("flex items-center gap-2 rounded-lg px-3 py-3 text-sm transition-colors duration-150", isActive ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-secondary/60")}>
                <Icon className="size-4" /> {label}
              </NavLink>
            ))}
          </nav>
        )}
      </header>
      <main className="mx-auto max-w-[1600px] px-4 py-6 md:px-8 md:py-8">
        <Outlet />
      </main>
    </div>
  );
}

/** Wraps routes that need a permission: people without it who open the URL see a notice instead. */
export function RequirePerm({ perm }: { perm: string }) {
  const { company } = useCurrentCompany();
  if (!company) return null;
  if (!company.perms.includes(perm))
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center" data-testid="owner-only-notice">
        <ShieldAlert className="mx-auto size-8 text-amber-300" />
        <h1 className="mt-3 font-heading text-2xl font-semibold">Not available for your role</h1>
        <p className="mt-1 text-sm text-muted-foreground">Ask the company admin to give you access to this page.</p>
      </div>
    );
  return <Outlet />;
}

function Gate({ icon: Icon, title, text, testid }: { icon: typeof ShieldAlert; title: string; text: string; testid: string }) {
  return (
    <div className="grid min-h-screen place-items-center bg-background p-6">
      <div className="max-w-md space-y-4 rounded-xl border border-border bg-card p-8 text-center" data-testid={testid}>
        <Icon className="mx-auto size-9 text-amber-300" />
        <h1 className="font-heading text-2xl font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{text}</p>
        <div className="flex justify-center" data-testid="gate-user-menu">
          <UserButton />
        </div>
      </div>
    </div>
  );
}

import { NavLink, Navigate, Outlet } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Boxes, Brain, CalendarCheck, Factory, FileSpreadsheet, FileText, Landmark, LogOut, Receipt, ScanLine, Scissors, Settings2, ShoppingCart, Users, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiError, apiGet } from "@/lib/api";
import { keys, useToday } from "@/lib/queries";
import { endSession } from "@/lib/session";
import type { Me } from "@/lib/types";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/", label: "Stock", icon: Boxes, testid: "nav-stock" },
  { to: "/scan", label: "Scan Bill", icon: ScanLine, testid: "nav-scan" },
  { to: "/import", label: "Import Excel", icon: FileSpreadsheet, testid: "nav-import" },
  { to: "/purchase-orders", label: "Purchase", icon: ShoppingCart, testid: "nav-purchase-orders" },
  { to: "/sales", label: "Sales", icon: Receipt, testid: "nav-sales" },
  { to: "/orders", label: "Bills", icon: FileText, testid: "nav-orders" },
  { to: "/daily", label: "Day Close", icon: CalendarCheck, testid: "nav-daily" },
  { to: "/customers", label: "Customers", icon: Users, testid: "nav-customers" },
  { to: "/services", label: "Services", icon: Scissors, testid: "nav-services" },
  { to: "/manufacturing", label: "Manufacturing", icon: Factory, testid: "nav-manufacturing" },
  { to: "/expenses", label: "Expenses", icon: Wallet, testid: "nav-expenses" },
  { to: "/reports", label: "P&L", icon: BarChart3, testid: "nav-reports" },
  { to: "/gst", label: "GST", icon: Landmark, testid: "nav-gst" },
  { to: "/insights", label: "AI Insights", icon: Brain, testid: "nav-insights" },
  { to: "/settings", label: "Settings", icon: Settings2, testid: "nav-settings" },
];

export default function AppShell() {
  const me = useQuery({ queryKey: keys.me, queryFn: () => apiGet<Me>("/auth/me"), retry: false });
  useToday();
  if (me.error instanceof ApiError && me.error.status === 401) return <Navigate to="/login" replace />;

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-xl print:hidden">
        <div className="mx-auto flex max-w-[1600px] items-center gap-4 px-4 py-3 md:px-8">
          <NavLink to="/" className="flex items-center gap-2.5" data-testid="brand-link">
            <span className="grid size-8 place-items-center rounded-md bg-primary font-heading text-sm font-bold text-primary-foreground">
              B2
            </span>
            <span className="font-heading text-lg font-semibold tracking-tight">
              Bill2Stock
            </span>
          </NavLink>
          <nav className="-mx-1 flex flex-1 items-center gap-1 overflow-x-auto px-1" data-testid="main-nav">
            {NAV.map(({ to, label, icon: Icon, testid }) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/"}
                data-testid={testid}
                className={({ isActive }) =>
                  cn(
                    "flex shrink-0 items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors duration-150",
                    isActive
                      ? "bg-secondary text-foreground"
                      : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
                  )
                }
              >
                <Icon className="size-4" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void endSession()}
            data-testid="logout-button"
            className="text-muted-foreground"
          >
            <LogOut className="size-4" />
            <span className="hidden md:inline">Lock</span>
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-[1600px] px-4 py-6 md:px-8 md:py-8">
        <Outlet />
      </main>
    </div>
  );
}

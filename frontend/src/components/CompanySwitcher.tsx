import { useNavigate } from "react-router-dom";
import { Building2, Check, ChevronDown, Crown, LayoutGrid } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { selectCompany } from "@/lib/company";
import type { CompanyOut } from "@/lib/types";

export function CompanySwitcher({ current, companies, isSuper }: { current?: CompanyOut; companies: CompanyOut[]; isSuper: boolean }) {
  const navigate = useNavigate();
  const go = (id: string) => {
    selectCompany(id);
    navigate("/");
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex max-w-[220px] items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1.5 text-sm transition-colors duration-150 hover:bg-secondary"
        data-testid="company-switcher"
      >
        {current?.logo ? <img src={current.logo} alt="" className="size-5 shrink-0 rounded bg-white object-contain" data-testid="switcher-logo" /> : <Building2 className="size-4 shrink-0 text-primary" />}
        <span className="truncate font-medium" data-testid="current-company-name">{current?.name ?? "Choose company"}</span>
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Switch company</DropdownMenuLabel>
          {companies.filter((c) => c.usable && !c.is_demo).map((c) => (
            <DropdownMenuItem key={c.id} onClick={() => go(c.id)} data-testid={`switch-company-${c.id}`}>
              <span className="flex-1 truncate">{c.name}</span>
              <span className="text-[10px] uppercase text-muted-foreground">{c.role}</span>
              {c.id === current?.id && <Check className="size-3.5 text-primary" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => navigate("/companies")} data-testid="manage-companies-link">
          <LayoutGrid className="size-4" /> All companies
        </DropdownMenuItem>
        {isSuper && (
          <DropdownMenuItem onClick={() => navigate("/superadmin")} data-testid="superadmin-link">
            <Crown className="size-4 text-amber-300" /> Super Admin
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

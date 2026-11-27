import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Scissors, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { NumInput } from "@/components/NumInput";
import { apiDelete, apiPost } from "@/lib/api";
import { DIVISION_LABELS, DIVISION_TONE, DIVISIONS, UNITS } from "@/lib/divisions";
import { errorMessage, money, qty } from "@/lib/format";
import { invalidateStock, useServices, useSettings, useToday } from "@/lib/queries";
import type { OkResult, ServiceCreate, ServiceDivision, ServiceJob } from "@/lib/types";
import { cn } from "@/lib/utils";

const PRESET: Record<ServiceDivision, { service_type: string; unit: string }> = {
  fabric: { service_type: "Stitching", unit: "mtr" },
  wallpaper: { service_type: "Installation", unit: "sqft" },
  curtains: { service_type: "Curtain stitching", unit: "mtr" },
  trade: { service_type: "Fitting", unit: "pcs" },
  manufacturing: { service_type: "Job work", unit: "pcs" },
};
const num = "text-right font-mono tabular-nums";

export default function Services() {
  const { settings } = useSettings();
  const services = useServices();
  const [filter, setFilter] = useState<"all" | ServiceDivision>("all");
  const [deleting, setDeleting] = useState<ServiceJob | null>(null);
  const m = (n: number) => money(n, settings.currency);

  const rows = useMemo(() => {
    const list = services.data && !services.isError ? services.data : [];
    return filter === "all" ? list : list.filter((s) => s.division === filter);
  }, [services.data, services.isError, filter]);
  const sum = (f: (s: ServiceJob) => number) => rows.reduce((a, s) => a + f(s), 0);

  const del = useMutation({
    mutationFn: (id: string) => apiDelete<OkResult>(`/services/${id}`),
    onSuccess: async () => {
      toast.success("Service entry deleted");
      setDeleting(null);
      await invalidateStock();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Services · stitching &amp; installation</p>
        <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Service jobs</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Charge by the unit of work — ₹ per metre stitched or ₹ per sqft installed. Labour cost is subtracted to give the service profit.
        </p>
      </div>
      <div className="grid gap-6 xl:grid-cols-[400px_1fr]">
        <ServiceForm currency={settings.currency} />
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1 rounded-lg border border-border bg-card p-1" data-testid="services-filter-tabs">
            {(["all", "fabric", "wallpaper", "trade", "manufacturing"] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setFilter(d)}
                className={cn("rounded-md px-3 py-1.5 text-sm transition-colors duration-150", filter === d ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground")}
                data-testid={`services-filter-${d}`}
              >
                {d === "all" ? "All" : DIVISION_LABELS[d]}
              </button>
            ))}
          </div>
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <Table data-testid="services-table">
              <TableHeader>
                <TableRow className="bg-muted/60 hover:bg-muted/60">
                  <TableHead>Date</TableHead>
                  <TableHead>Service</TableHead>
                  <TableHead className="text-right">Work</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                  <TableHead className="text-right">Discount</TableHead>
                  <TableHead className="text-right">Charged</TableHead>
                  <TableHead className="owner-only text-right">Labour</TableHead>
                  <TableHead className="owner-only text-right">Profit</TableHead>
                  <TableHead className="need-sales_delete w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={9} className="py-12 text-center text-muted-foreground" data-testid="services-empty">
                      {services.isLoading ? "Loading…" : services.isError ? "Services could not be loaded right now." : "No service jobs yet."}
                    </TableCell>
                  </TableRow>
                )}
                {rows.map((s) => (
                  <TableRow key={s.id} className="even:bg-muted/30" data-testid={`service-row-${s.id}`}>
                    <TableCell className="font-mono text-xs">{s.date}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium">{s.service_type}</span>
                        <Badge variant="outline" className={cn("h-4 px-1.5 text-[10px] font-normal", DIVISION_TONE[s.division])}>{DIVISION_LABELS[s.division]}</Badge>
                      </div>
                      {(s.customer || s.note) && <div className="text-xs text-muted-foreground">{[s.customer, s.note].filter(Boolean).join(" · ")}</div>}
                    </TableCell>
                    <TableCell className={num}>{qty(s.qty)} <span className="text-[10px] text-muted-foreground">{s.unit}</span></TableCell>
                    <TableCell className={num}>{m(s.rate)}</TableCell>
                    <TableCell className={cn(num, "text-amber-300")}>{m(s.discount_amount)}</TableCell>
                    <TableCell className={num}>{m(s.amount)}</TableCell>
                    <TableCell className={cn(num, "owner-only text-muted-foreground")}>{m(s.labour_cost)}</TableCell>
                    <TableCell className={cn(num, "owner-only", s.profit >= 0 ? "text-emerald-400" : "text-red-400")}>{m(s.profit)}</TableCell>
                    <TableCell className="need-sales_delete">
                      <Button size="icon-sm" variant="ghost" onClick={() => setDeleting(s)} data-testid={`service-delete-${s.id}`}>
                        <Trash2 className="size-4 text-red-400" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              {rows.length > 0 && (
                <TableFooter>
                  <TableRow className="bg-muted/60 font-medium" data-testid="services-totals-row">
                    <TableCell colSpan={4}>{rows.length} jobs</TableCell>
                    <TableCell className={cn(num, "text-amber-300")}>{m(sum((s) => s.discount_amount))}</TableCell>
                    <TableCell className={num} data-testid="services-total-amount">{m(sum((s) => s.amount))}</TableCell>
                    <TableCell className={cn(num, "owner-only")}>{m(sum((s) => s.labour_cost))}</TableCell>
                    <TableCell className={cn(num, "owner-only text-emerald-400")} data-testid="services-total-profit">{m(sum((s) => s.profit))}</TableCell>
                    <TableCell className="need-sales_delete" />
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this service entry?"
        description={deleting ? `${deleting.service_type} on ${deleting.date} for ${m(deleting.amount)}` : ""}
        pending={del.isPending}
        onConfirm={() => deleting && del.mutate(deleting.id)}
      />
    </div>
  );
}

function ServiceForm({ currency }: { currency: string }) {
  const today = useToday().data?.date ?? "";
  const blank = (): ServiceCreate => ({ division: "fabric", ...PRESET.fabric, date: "", qty: 1, rate: 0, discount_pct: 0, labour_cost: 0, customer: "", note: "" });
  const [f, setF] = useState<ServiceCreate>(blank);
  const set = (p: Partial<ServiceCreate>) => setF((x) => ({ ...x, ...p }));
  const gross = f.qty * f.rate;
  const disc = (gross * f.discount_pct) / 100;
  const m = (n: number) => money(n, currency);

  const save = useMutation({
    mutationFn: () => apiPost<ServiceJob>("/services", { ...f, date: f.date || today || null }),
    onSuccess: async (j) => {
      toast.success(`${j.service_type} recorded: ${m(j.amount)}`);
      setF((x) => ({ ...blank(), division: x.division, service_type: x.service_type, unit: x.unit, rate: x.rate }));
      await invalidateStock();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!f.service_type.trim()) return void toast.error("Enter the service name");
        if (f.qty <= 0) return void toast.error("Work quantity must be more than 0");
        save.mutate();
      }}
      className="h-fit space-y-4 rounded-xl border border-border bg-card p-5"
      data-testid="service-form"
    >
      <div className="flex items-center gap-2">
        <Scissors className="size-4 text-fuchsia-300" />
        <h2 className="font-heading text-lg font-semibold">Record a service job</h2>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Division</Label>
          <Select value={f.division} onValueChange={(v: string) => set({ division: v as ServiceDivision, ...PRESET[v as ServiceDivision] })}>
            <SelectTrigger className="w-full" data-testid="service-division-select">
              <SelectValue>{(v) => DIVISION_LABELS[v as ServiceDivision]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {DIVISIONS.map((d) => (
                <SelectItem key={d} value={d} data-testid={`service-division-${d}`}>{DIVISION_LABELS[d]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sv-type">Service</Label>
          <Input id="sv-type" value={f.service_type} onChange={(e) => set({ service_type: e.target.value })} list="service-types" data-testid="service-type-input" />
          <datalist id="service-types">
            {["Stitching", "Alteration", "Installation", "Removal", "Fitting", "Job work"].map((s) => <option key={s} value={s} />)}
          </datalist>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sv-qty">Work done</Label>
          <NumInput id="sv-qty" value={f.qty} onChange={(v) => set({ qty: v ?? 0 })} data-testid="service-qty-input" />
        </div>
        <div className="space-y-1.5">
          <Label>Unit</Label>
          <Select value={f.unit} onValueChange={(v: string) => set({ unit: v })}>
            <SelectTrigger className="w-full" data-testid="service-unit-select">
              <SelectValue>{(v) => String(v)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {UNITS.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sv-rate">Rate per {f.unit}</Label>
          <NumInput id="sv-rate" value={f.rate} onChange={(v) => set({ rate: v ?? 0 })} data-testid="service-rate-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sv-disc">Discount %</Label>
          <NumInput id="sv-disc" value={f.discount_pct} onChange={(v) => set({ discount_pct: v ?? 0 })} data-testid="service-discount-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sv-lab">Labour cost</Label>
          <NumInput id="sv-lab" value={f.labour_cost} onChange={(v) => set({ labour_cost: v ?? 0 })} data-testid="service-labour-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sv-date">Date</Label>
          <Input id="sv-date" type="date" value={f.date || today} onChange={(e) => set({ date: e.target.value })} data-testid="service-date-input" />
        </div>
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="sv-cust">Customer / note</Label>
          <Input id="sv-cust" value={f.customer} onChange={(e) => set({ customer: e.target.value })} placeholder="Optional" data-testid="service-customer-input" />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/50 p-3 text-sm">
        <div><div className="text-xs text-muted-foreground">Charge</div><div className="font-mono" data-testid="service-preview-amount">{m(gross - disc)}</div></div>
        <div><div className="text-xs text-muted-foreground">Discount</div><div className="font-mono text-amber-300">{m(disc)}</div></div>
        <div><div className="text-xs text-muted-foreground">Profit</div><div className="font-mono text-emerald-400" data-testid="service-preview-profit">{m(gross - disc - f.labour_cost)}</div></div>
      </div>
      <Button type="submit" className="w-full" disabled={save.isPending} data-testid="service-submit-button">
        {save.isPending ? "Saving…" : "Record service"}
      </Button>
    </form>
  );
}

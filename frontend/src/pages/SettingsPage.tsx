import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NumInput } from "@/components/NumInput";
import { apiPost, apiPut } from "@/lib/api";
import { errorMessage, money } from "@/lib/format";
import { computeMrp } from "@/lib/pricing";
import { invalidateStock, keys, useSettings } from "@/lib/queries";
import { queryClient } from "@/lib/queryClient";
import type { FormulaMode, Me, Settings } from "@/lib/types";

const FORMULA_LABELS: Record<FormulaMode, string> = {
  gst_margin: "Cost + GST % + margin %",
  multiplier: "Cost × multiplier",
};

export default function SettingsPage() {
  const { data, isLoading } = useSettings();
  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Configuration</p>
        <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Settings</h1>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        {data ? (
          <PricingForm initial={data} />
        ) : (
          <div className="h-80 animate-pulse rounded-xl border border-border bg-card" data-testid="settings-loading">
            {!isLoading && <p className="p-6 text-sm text-muted-foreground">Settings could not be loaded right now.</p>}
          </div>
        )}
        <PinForm />
      </div>
    </div>
  );
}

function PricingForm({ initial }: { initial: Settings }) {
  const [s, setS] = useState<Settings>(initial);
  const set = (patch: Partial<Settings>) => setS((x) => ({ ...x, ...patch }));
  const example = computeMrp(
    { base_cost: 100, pricing_mode: "default", gst_pct: null, margin_pct: null, multiplier: null, fixed_mrp: null },
    s,
  );
  const emailOk = !s.report_email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.report_email);

  const save = useMutation({
    mutationFn: () => apiPut<Settings>("/settings", s),
    onSuccess: async (saved) => {
      queryClient.setQueryData(keys.settings, saved);
      await invalidateStock();
      toast.success("Settings saved — default MRPs recalculated");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!emailOk) return void toast.error("Enter a valid email address for the monthly review");
        save.mutate();
      }}
      className="space-y-6 rounded-xl border border-border bg-card p-6"
      data-testid="settings-form"
    >
      <div>
        <h2 className="font-heading text-xl font-semibold">Default MRP formula</h2>
        <p className="text-sm text-muted-foreground">Used by every product set to “Store default”. Products with their own formula or a fixed MRP are not affected.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label>Default formula</Label>
          <Select value={s.default_mode} onValueChange={(v: string) => set({ default_mode: v as FormulaMode })}>
            <SelectTrigger className="w-full" data-testid="settings-mode-select">
              <SelectValue>{(v) => FORMULA_LABELS[v as FormulaMode]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="gst_margin" data-testid="settings-mode-gst_margin">{FORMULA_LABELS.gst_margin}</SelectItem>
              <SelectItem value="multiplier" data-testid="settings-mode-multiplier">{FORMULA_LABELS.multiplier}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="st-gst">Default GST %</Label>
          <NumInput id="st-gst" value={s.default_gst_pct} onChange={(v) => set({ default_gst_pct: v ?? 0 })} data-testid="settings-gst-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="st-margin">Default margin %</Label>
          <NumInput id="st-margin" value={s.default_margin_pct} onChange={(v) => set({ default_margin_pct: v ?? 0 })} data-testid="settings-margin-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="st-mult">Default multiplier</Label>
          <NumInput id="st-mult" value={s.default_multiplier} onChange={(v) => set({ default_multiplier: v ?? 1 })} data-testid="settings-multiplier-input" />
        </div>
        <div className="flex items-end gap-2 pb-2">
          <Checkbox id="st-round" checked={s.round_mrp} onCheckedChange={(c) => set({ round_mrp: c === true })} data-testid="settings-round-checkbox" />
          <Label htmlFor="st-round">Round MRP up to whole number</Label>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="st-prefix">Product code prefix</Label>
          <Input id="st-prefix" value={s.code_prefix} onChange={(e) => set({ code_prefix: e.target.value })} className="font-mono" data-testid="settings-prefix-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="st-cur">Currency symbol</Label>
          <Input id="st-cur" value={s.currency} onChange={(e) => set({ currency: e.target.value })} className="font-mono" data-testid="settings-currency-input" />
        </div>
        <div className="border-t border-border pt-4 sm:col-span-2">
          <h3 className="font-heading text-base font-semibold">Bills &amp; monthly review</h3>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="st-shop">Shop name (on bills)</Label>
          <Input id="st-shop" value={s.shop_name} onChange={(e) => set({ shop_name: e.target.value })} data-testid="settings-shop-name-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="st-shop-phone">Shop phone</Label>
          <Input id="st-shop-phone" value={s.shop_phone} onChange={(e) => set({ shop_phone: e.target.value })} data-testid="settings-shop-phone-input" />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="st-shop-addr">Shop address</Label>
          <Input id="st-shop-addr" value={s.shop_address} onChange={(e) => set({ shop_address: e.target.value })} data-testid="settings-shop-address-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="st-gstin">Shop GSTIN (tax invoices)</Label>
          <Input id="st-gstin" value={s.gstin} onChange={(e) => set({ gstin: e.target.value.toUpperCase() })} className="font-mono" data-testid="settings-gstin-input" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="st-sgst">Service GST %</Label>
            <NumInput id="st-sgst" value={s.service_gst_pct} onChange={(v) => set({ service_gst_pct: v ?? 0 })} data-testid="settings-service-gst-input" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="st-sac">Service SAC</Label>
            <Input id="st-sac" value={s.service_sac} onChange={(e) => set({ service_sac: e.target.value })} className="font-mono" data-testid="settings-service-sac-input" />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="st-email">Monthly review email</Label>
          <Input id="st-email" type="email" value={s.report_email} onChange={(e) => set({ report_email: e.target.value.trim() })} placeholder="Leave empty to only save in the app" data-testid="settings-report-email-input" />
        </div>
        <div className="flex items-end gap-2 pb-2">
          <Checkbox id="st-monthly" checked={s.monthly_report_enabled} onCheckedChange={(c) => set({ monthly_report_enabled: c === true })} data-testid="settings-monthly-checkbox" />
          <Label htmlFor="st-monthly">Run the AI review on the 1st of every month</Label>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 p-4">
        <div className="text-sm">
          <span className="text-muted-foreground">Example: base cost {money(100, s.currency)} → </span>
          <span className="font-mono text-lg font-medium text-emerald-400" data-testid="settings-example-mrp">{money(example.mrp, s.currency)}</span>
          <div className="text-xs text-muted-foreground">{example.label}</div>
        </div>
        <Button type="submit" disabled={save.isPending} data-testid="settings-save-button">
          {save.isPending ? "Saving…" : "Save settings"}
        </Button>
      </div>
    </form>
  );
}

function PinForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const change = useMutation({
    mutationFn: () => apiPost<Me>("/auth/change-pin", { current_pin: current, new_pin: next }),
    onSuccess: () => {
      toast.success("PIN changed");
      setCurrent("");
      setNext("");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!/^\d{4,8}$/.test(next)) return void toast.error("New PIN must be 4–8 digits");
        change.mutate();
      }}
      className="h-fit space-y-4 rounded-xl border border-border bg-card p-6"
      data-testid="pin-change-form"
    >
      <div>
        <h2 className="font-heading text-xl font-semibold">Change PIN</h2>
        <p className="text-sm text-muted-foreground">The PIN unlocks this app on any device.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pc-cur">Current PIN</Label>
        <Input id="pc-cur" type="password" inputMode="numeric" value={current} onChange={(e) => setCurrent(e.target.value)} data-testid="pin-current-input" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pc-new">New PIN (4–8 digits)</Label>
        <Input id="pc-new" type="password" inputMode="numeric" value={next} onChange={(e) => setNext(e.target.value)} data-testid="pin-new-input" />
      </div>
      <Button type="submit" variant="secondary" disabled={change.isPending || !current || !next} data-testid="pin-change-button">
        {change.isPending ? "Saving…" : "Change PIN"}
      </Button>
    </form>
  );
}

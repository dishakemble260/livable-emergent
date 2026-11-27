import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NumInput } from "@/components/NumInput";
import { computeMrp, MODE_LABELS } from "@/lib/pricing";
import type { PricingMode, Settings } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface PricingValue {
  base_cost: number;
  pricing_mode: PricingMode;
  gst_pct: number | null;
  margin_pct: number | null;
  multiplier: number | null;
  fixed_mrp: number | null;
}

interface Props {
  value: PricingValue;
  onChange: (patch: Partial<PricingValue>) => void;
  settings: Settings;
  testid: string;
  compact?: boolean;
  hideGst?: boolean; // the product dialog has its own GST field
}

const MODES = Object.keys(MODE_LABELS) as PricingMode[];

export function defaultFormulaText(s: Settings): string {
  return s.default_mode === "multiplier"
    ? `Cost × ${s.default_multiplier}, then GST`
    : `Cost +${s.default_margin_pct}% margin${s.default_architect_pct ? ` +${s.default_architect_pct}% architect` : ""}, then GST`;
}

export function PricingFields({ value, onChange, settings, testid, compact, hideGst }: Props) {
  const setMode = (raw: string) => {
    const mode = raw as PricingMode;
    const patch: Partial<PricingValue> = { pricing_mode: mode };
    if (mode === "multiplier" && value.multiplier === null) patch.multiplier = settings.default_multiplier;
    if (mode === "gst_margin") {
      if (value.gst_pct === null) patch.gst_pct = settings.default_gst_pct;
      if (value.margin_pct === null) patch.margin_pct = settings.default_margin_pct;
    }
    if (mode === "fixed" && value.fixed_mrp === null) patch.fixed_mrp = computeMrp(value, settings).mrp;
    onChange(patch);
  };
  const inputCls = compact ? "h-8 w-[72px] text-xs" : "w-full";
  const tag = (t: string) => (
    <span className={cn("shrink-0 text-muted-foreground", compact ? "text-[11px]" : "text-xs")}>{t}</span>
  );

  return (
    <div className={cn("flex gap-2", compact ? "items-center" : "flex-col")}>
      <Select value={value.pricing_mode} onValueChange={setMode}>
        <SelectTrigger
          size={compact ? "sm" : "default"}
          className={compact ? "w-[168px] text-xs" : "w-full"}
          data-testid={`${testid}-mode-select`}
        >
          <SelectValue>{(v) => MODE_LABELS[v as PricingMode]}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {MODES.map((m) => (
            <SelectItem key={m} value={m} data-testid={`${testid}-mode-${m}`}>
              {MODE_LABELS[m]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className={cn("flex items-center gap-2", !compact && "min-h-9")}>
        {value.pricing_mode === "default" && tag(defaultFormulaText(settings))}
        {value.pricing_mode === "multiplier" && (
          <>
            {tag("×")}
            <NumInput
              value={value.multiplier}
              onChange={(v) => onChange({ multiplier: v })}
              placeholder={String(settings.default_multiplier)}
              className={inputCls}
              data-testid={`${testid}-multiplier-input`}
            />
          </>
        )}
        {value.pricing_mode === "gst_margin" && (
          <>
            {!hideGst && tag("GST%")}
            {!hideGst && <NumInput
              value={value.gst_pct}
              onChange={(v) => onChange({ gst_pct: v })}
              placeholder={String(settings.default_gst_pct)}
              className={inputCls}
              data-testid={`${testid}-gst-input`}
            />}
            {tag("Margin%")}
            <NumInput
              value={value.margin_pct}
              onChange={(v) => onChange({ margin_pct: v })}
              placeholder={String(settings.default_margin_pct)}
              className={inputCls}
              data-testid={`${testid}-margin-input`}
            />
          </>
        )}
        {value.pricing_mode === "fixed" && (
          <>
            {tag("MRP")}
            <NumInput
              value={value.fixed_mrp}
              onChange={(v) => onChange({ fixed_mrp: v })}
              className={inputCls}
              data-testid={`${testid}-fixed-input`}
            />
          </>
        )}
      </div>
    </div>
  );
}

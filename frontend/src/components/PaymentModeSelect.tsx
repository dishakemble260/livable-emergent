import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PaymentMode } from "@/lib/types";

export const PAYMENT_MODES: { value: PaymentMode; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "card", label: "Card" },
  { value: "bank", label: "Bank" },
];

export const modeLabel = (m: string) => PAYMENT_MODES.find((x) => x.value === m)?.label ?? m;

export function PaymentModeSelect({ value, onChange, testid, size = "default" }: { value: PaymentMode; onChange: (m: PaymentMode) => void; testid: string; size?: "sm" | "default" }) {
  return (
    <Select value={value} onValueChange={(v: string) => onChange(v as PaymentMode)}>
      <SelectTrigger size={size} className="w-[96px]" data-testid={testid}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {PAYMENT_MODES.map((m) => (
          <SelectItem key={m.value} value={m.value} data-testid={`${testid}-${m.value}`}>{m.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

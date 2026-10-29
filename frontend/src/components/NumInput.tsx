import { useEffect, useState, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Props = Omit<ComponentProps<typeof Input>, "value" | "onChange" | "type"> & {
  value: number | null;
  onChange: (v: number | null) => void;
};

/** Number input that keeps the typed text (so "12." or "" don't jump) and reports number | null. */
export function NumInput({ value, onChange, className, ...rest }: Props) {
  const [text, setText] = useState(value === null ? "" : String(value));
  useEffect(() => {
    setText((prev) => {
      const prevNum = prev === "" ? null : Number(prev);
      return prevNum === value ? prev : value === null ? "" : String(value);
    });
  }, [value]);
  return (
    <Input
      type="number"
      step="any"
      inputMode="decimal"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = e.target.value === "" ? null : Number(e.target.value);
        onChange(n === null || Number.isFinite(n) ? n : null);
      }}
      className={cn("no-spin font-mono tabular-nums", className)}
      {...rest}
    />
  );
}

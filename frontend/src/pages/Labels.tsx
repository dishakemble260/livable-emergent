import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import JsBarcode from "jsbarcode";
import { ArrowLeft, Printer } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { NumInput } from "@/components/NumInput";
import { apiGet } from "@/lib/api";
import { money } from "@/lib/format";
import { useProducts, useSettings } from "@/lib/queries";
import type { Asset } from "@/lib/types";

function Barcode({ value, height }: { value: string; height: number }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (ref.current) JsBarcode(ref.current, value, { format: "CODE128", displayValue: false, margin: 0, height, width: 1.4 });
  }, [value, height]);
  return <svg ref={ref} className="max-w-full" />;
}

/** Barcode labels (Code 128) sized for the label roll in Settings — print on the TSC printer with the same label size. */
export default function Labels() {
  const state = (useLocation().state ?? {}) as { ids?: string[]; kind?: "product" | "asset" };
  const ids = state.ids ?? [];
  const { settings } = useSettings();
  const products = useProducts();
  const assets = useQuery({ queryKey: ["assets"], queryFn: () => apiGet<Asset[]>("/assets"), enabled: state.kind === "asset" });
  const [copies, setCopies] = useState<number | null>(1);
  const w = settings.label_width_mm ?? 50;
  const h = settings.label_height_mm ?? 25;
  const items =
    state.kind === "asset"
      ? (assets.data ?? []).filter((a) => ids.includes(a.id)).map((a) => ({ id: a.id, code: a.code, name: a.name, price: "" }))
      : (products.data ?? []).filter((p) => ids.includes(p.id)).map((p) => ({ id: p.id, code: p.code, name: p.name, price: money(p.mrp, settings.currency) }));
  const n = Math.max(1, Math.min(50, copies ?? 1));

  return (
    <div className="space-y-4">
      <style>{`@media print { @page { size: ${w}mm ${h}mm; margin: 0; } body * { visibility: hidden; } #label-sheet, #label-sheet * { visibility: visible; } #label-sheet { position: absolute; inset: 0; } }`}</style>
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link to={state.kind === "asset" ? "/assets" : "/"} className={buttonVariants({ variant: "ghost" })} data-testid="labels-back"><ArrowLeft className="size-4" /> Back</Link>
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Label {w}×{h} mm (change in Settings) · copies</span>
          <NumInput value={copies} onChange={setCopies} className="w-16" data-testid="labels-copies" />
          <Button onClick={() => window.print()} disabled={!items.length} data-testid="labels-print-button"><Printer className="size-4" /> Print {items.length * n} labels</Button>
        </div>
      </div>
      {!items.length && <p className="py-16 text-center text-muted-foreground" data-testid="labels-empty">Tick items first, then choose Labels.</p>}
      <div id="label-sheet" className="flex flex-wrap gap-3 print:block print:gap-0">
        {items.flatMap((it) => Array.from({ length: n }, (_, c) => (
          <div key={`${it.id}-${c}`} className="flex flex-col items-center justify-center overflow-hidden rounded border border-border bg-white p-1 text-center text-black print:rounded-none print:border-0" style={{ width: `${w}mm`, height: `${h}mm`, breakAfter: "page" }} data-testid={`label-${it.code}`}>
            <div className="w-full truncate text-[8px] font-semibold leading-tight">{it.name}</div>
            <Barcode value={it.code} height={Math.max(18, h * 1.6)} />
            <div className="flex w-full justify-between font-mono text-[8px] leading-tight"><span>{it.code}</span><span>{it.price}</span></div>
          </div>
        )))}
      </div>
    </div>
  );
}

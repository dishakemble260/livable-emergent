import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Tags, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NumInput } from "@/components/NumInput";
import { apiGet, apiPut } from "@/lib/api";
import { DIVISION_LABELS, DIVISIONS } from "@/lib/divisions";
import { errorMessage } from "@/lib/format";
import { invalidateStock, keys } from "@/lib/queries";
import { queryClient } from "@/lib/queryClient";
import type { CategoryDef, DiscountCategory, Settings } from "@/lib/types";

type Masters = Pick<Settings, "categories" | "units" | "locations" | "discount_categories" | "code_prefix" | "code_template" | "serial_digits" | "label_width_mm" | "label_height_mm" | "default_architect_pct">;

function Chips({ items, onChange, testid, placeholder }: { items: string[]; onChange: (v: string[]) => void; testid: string; placeholder: string }) {
  const [v, setV] = useState("");
  const add = () => { const t = v.trim(); if (t && !items.includes(t)) onChange([...items, t]); setV(""); };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {items.map((x) => (
          <span key={x} className="inline-flex items-center gap-1 rounded-md border border-border bg-background/60 px-2 py-0.5 text-xs" data-testid={`${testid}-chip-${x}`}>
            {x}<button type="button" onClick={() => onChange(items.filter((i) => i !== x))} aria-label={`Remove ${x}`}><X className="size-3" /></button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <Input value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} placeholder={placeholder} className="h-8" data-testid={`${testid}-input`} />
        <Button type="button" size="sm" variant="secondary" onClick={add} data-testid={`${testid}-add`}><Plus className="size-4" /></Button>
      </div>
    </div>
  );
}

/** Settings → categories, units, locations, discount categories, item-code generator, label size. */
export function MastersCard({ initial }: { initial: Settings }) {
  const [m, setM] = useState<Masters>({
    categories: initial.categories ?? [], units: initial.units ?? [], locations: initial.locations ?? [], discount_categories: initial.discount_categories ?? [],
    code_prefix: initial.code_prefix, code_template: initial.code_template ?? "{PREFIX}{SERIAL}", serial_digits: initial.serial_digits ?? 4,
    label_width_mm: initial.label_width_mm ?? 50, label_height_mm: initial.label_height_mm ?? 25, default_architect_pct: initial.default_architect_pct ?? 0,
  });
  const set = (p: Partial<Masters>) => setM((x) => ({ ...x, ...p }));
  const [newCat, setNewCat] = useState({ name: "", division: "curtains" });
  const preview = useQuery({
    queryKey: ["code-preview", m.code_prefix, m.code_template, m.serial_digits, initial.code_template],
    queryFn: () => apiGet<string[]>(`/codes/preview?count=3&category=Curtain%20tracks&division=curtains&mrp=2500`),
  });
  const save = useMutation({
    mutationFn: () => apiPut<Settings>("/settings", { ...(queryClient.getQueryData<Settings>(keys.settings) ?? initial), ...m }),
    onSuccess: async (saved) => {
      queryClient.setQueryData(keys.settings, saved);
      await Promise.all([invalidateStock(), queryClient.invalidateQueries({ queryKey: ["code-preview"] })]);
      toast.success("Lists and code format saved");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const setCat = (i: number, p: Partial<CategoryDef>) => set({ categories: m.categories.map((c, j) => (j === i ? { ...c, ...p } : c)) });
  const setDisc = (i: number, p: Partial<DiscountCategory>) => set({ discount_categories: m.discount_categories.map((c, j) => (j === i ? { ...c, ...p } : c)) });

  return (
    <div className="space-y-6 rounded-xl border border-border bg-card p-6 lg:col-span-2" data-testid="masters-card">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Tags className="mt-1 size-5 text-primary" />
          <div>
            <h2 className="font-heading text-xl font-semibold">Categories, units, locations & codes</h2>
            <p className="text-sm text-muted-foreground">Used everywhere: stock, purchase, manufacturing, quotations, bills and reports.</p>
          </div>
        </div>
        <Button onClick={() => save.mutate()} disabled={save.isPending} data-testid="masters-save-button">{save.isPending ? "Saving…" : "Save lists"}</Button>
      </div>

      <section className="space-y-2">
        <h3 className="text-sm font-medium">Categories & subcategories <span className="text-muted-foreground">(optional margin / architect / GST defaults per category)</span></h3>
        <div className="space-y-2">
          {m.categories.map((c, i) => (
            <div key={`${c.name}-${i}`} className="grid gap-2 rounded-lg border border-border/70 p-2 md:grid-cols-[180px_110px_1fr_auto]" data-testid={`category-row-${c.name}`}>
              <div>
                <p className="text-sm font-medium">{c.name}</p>
                <p className="text-[11px] text-muted-foreground">{DIVISION_LABELS[c.division as keyof typeof DIVISION_LABELS] ?? c.division}</p>
              </div>
              <div className="grid grid-cols-3 gap-1 text-[10px] text-muted-foreground">
                <label>Margin%<NumInput value={c.margin_pct ?? null} onChange={(v) => setCat(i, { margin_pct: v })} className="h-7 text-xs" data-testid={`category-margin-${c.name}`} /></label>
                <label>Arch%<NumInput value={c.architect_pct ?? null} onChange={(v) => setCat(i, { architect_pct: v })} className="h-7 text-xs" /></label>
                <label>GST%<NumInput value={c.gst_pct ?? null} onChange={(v) => setCat(i, { gst_pct: v })} className="h-7 text-xs" data-testid={`category-gst-${c.name}`} /></label>
              </div>
              <Chips items={c.subcategories} onChange={(subcategories) => setCat(i, { subcategories })} testid={`subcat-${c.name}`} placeholder="Add subcategory" />
              <Button type="button" size="icon-sm" variant="ghost" onClick={() => set({ categories: m.categories.filter((_, j) => j !== i) })} aria-label="Remove category"><X className="size-4" /></Button>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Input value={newCat.name} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })} placeholder="New category name" className="h-8 w-48" data-testid="category-new-name" />
          <select value={newCat.division} onChange={(e) => setNewCat({ ...newCat, division: e.target.value })} className="h-8 rounded-md border border-input bg-background px-2 text-sm" data-testid="category-new-division">
            {[...DIVISIONS, "assets"].map((d) => <option key={d} value={d}>{DIVISION_LABELS[d as keyof typeof DIVISION_LABELS] ?? "Assets"}</option>)}
          </select>
          <Button type="button" size="sm" variant="secondary" onClick={() => { if (newCat.name.trim()) { set({ categories: [...m.categories, { name: newCat.name.trim(), division: newCat.division, subcategories: [] }] }); setNewCat({ ...newCat, name: "" }); } }} data-testid="category-new-add"><Plus className="size-4" /> Add category</Button>
        </div>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="space-y-2"><h3 className="text-sm font-medium">Units</h3><Chips items={m.units} onChange={(units) => set({ units })} testid="units" placeholder="e.g. rft, pair" /></section>
        <section className="space-y-2"><h3 className="text-sm font-medium">Stock locations</h3><Chips items={m.locations} onChange={(locations) => set({ locations })} testid="locations" placeholder="e.g. Second godown" /></section>
      </div>

      <section className="space-y-2">
        <h3 className="text-sm font-medium">Discount categories <span className="text-muted-foreground">(applied on quotations and invoices; the max-discount and below-cost checks still apply)</span></h3>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {m.discount_categories.map((d, i) => (
            <div key={i} className="flex items-center gap-2" data-testid={`discount-cat-${d.name}`}>
              <Input value={d.name} onChange={(e) => setDisc(i, { name: e.target.value })} className="h-8" />
              <NumInput value={d.pct} onChange={(v) => setDisc(i, { pct: v ?? 0 })} className="h-8 w-20" data-testid={`discount-cat-pct-${i}`} />
              <span className="text-xs text-muted-foreground">%</span>
              <Button type="button" size="icon-sm" variant="ghost" onClick={() => set({ discount_categories: m.discount_categories.filter((_, j) => j !== i) })}><X className="size-4" /></Button>
            </div>
          ))}
          <Button type="button" size="sm" variant="secondary" className="w-fit" onClick={() => set({ discount_categories: [...m.discount_categories, { name: "New category", pct: 0 }] })} data-testid="discount-cat-add"><Plus className="size-4" /> Add</Button>
        </div>
      </section>

      <section className="grid gap-3 rounded-lg border border-border/70 p-4 md:grid-cols-4">
        <h3 className="text-sm font-medium md:col-span-4">Item-code generator</h3>
        <div className="space-y-1.5"><Label className="text-xs">Prefix</Label><Input value={m.code_prefix} onChange={(e) => set({ code_prefix: e.target.value.toUpperCase() })} className="font-mono" data-testid="code-prefix-input" /></div>
        <div className="space-y-1.5 md:col-span-2"><Label className="text-xs">Format</Label><Input value={m.code_template} onChange={(e) => set({ code_template: e.target.value })} className="font-mono" data-testid="code-template-input" />
          <p className="text-[11px] text-muted-foreground">{"{PREFIX} {CAT} (category letters) {DIV} {MRPBAND} (A=under ₹1k, B=₹1–2k…) {DISC} (D/N discount allowed) {SERIAL}"}. Cost is never put in a code.</p></div>
        <div className="space-y-1.5"><Label className="text-xs">Serial digits</Label><NumInput value={m.serial_digits} onChange={(v) => set({ serial_digits: Math.max(2, Math.min(8, v ?? 3)) })} data-testid="code-digits-input" /></div>
        <p className="text-xs md:col-span-4" data-testid="code-preview">Next codes (after saving): <span className="font-mono text-sky-300">{(preview.data ?? []).join(", ")}</span> <span className="text-muted-foreground">· codes can always be edited by hand and are checked for duplicates</span></p>
        <div className="space-y-1.5"><Label className="text-xs">Label width (mm)</Label><NumInput value={m.label_width_mm} onChange={(v) => set({ label_width_mm: v ?? 50 })} data-testid="label-width-input" /></div>
        <div className="space-y-1.5"><Label className="text-xs">Label height (mm)</Label><NumInput value={m.label_height_mm} onChange={(v) => set({ label_height_mm: v ?? 25 })} data-testid="label-height-input" /></div>
        <div className="space-y-1.5 md:col-span-2"><Label className="text-xs">Default architect allocation % (on cost)</Label><NumInput value={m.default_architect_pct} onChange={(v) => set({ default_architect_pct: v ?? 0 })} data-testid="default-architect-input" /></div>
      </section>
    </div>
  );
}

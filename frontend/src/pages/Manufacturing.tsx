import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Factory, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { NumInput } from "@/components/NumInput";
import { ProductDialog } from "@/components/ProductDialog";
import { apiDelete, apiPatch, apiPost } from "@/lib/api";
import { errorMessage, money, qty } from "@/lib/format";
import { computeMrp } from "@/lib/pricing";
import { invalidateStock, useProduction, useProducts, useSettings, useToday } from "@/lib/queries";
import type { Kind, OkResult, ProductionBatch, ProductionCreate, Settings, StockRow , ServiceCost } from "@/lib/types";
import { cn } from "@/lib/utils";

const num = "text-right font-mono tabular-nums";
let k = 0;
const newLine = () => ({ key: `m${k++}`, product_id: "", qty: null as number | null });

export default function Manufacturing() {
  const { settings } = useSettings();
  const products = useProducts();
  const batches = useProduction();
  const today = useToday().data?.date ?? "";
  const [month, setMonth] = useState("");
  const [adding, setAdding] = useState<Kind | null>(null);
  const [deleting, setDeleting] = useState<ProductionBatch | null>(null);
  const m = (n: number) => money(n, settings.currency);
  const all = products.data && !products.isError ? products.data : [];
  const activeMonth = month || today.slice(0, 7);

  const monthBatches = useMemo(
    () => (batches.data && !batches.isError ? batches.data : []).filter((b) => !activeMonth || b.date.startsWith(activeMonth)),
    [batches.data, batches.isError, activeMonth],
  );
  const usage = useMemo(() => {
    const map = new Map<string, { code: string; name: string; unit: string; qty: number; cost: number }>();
    for (const b of monthBatches)
      for (const u of b.materials) {
        const e = map.get(u.product_id) ?? { code: u.code, name: u.name, unit: u.unit, qty: 0, cost: 0 };
        e.qty += u.qty;
        e.cost += u.cost;
        map.set(u.product_id, e);
      }
    return [...map.values()].sort((a, b) => b.cost - a.cost);
  }, [monthBatches]);
  const produced = useMemo(() => {
    const map = new Map<string, { id: string; code: string; name: string; unit: string; qty: number; cost: number }>();
    for (const b of monthBatches) {
      const e = map.get(b.finished_product_id) ?? { id: b.finished_product_id, code: b.finished_code, name: b.finished_name, unit: b.finished_unit, qty: 0, cost: 0 };
      e.qty += b.qty_produced;
      e.cost += b.total_cost;
      map.set(b.finished_product_id, e);
    }
    return [...map.values()];
  }, [monthBatches]);

  const del = useMutation({
    mutationFn: (id: string) => apiDelete<OkResult>(`/production/${id}`),
    onSuccess: async () => {
      toast.success("Batch undone — materials back in stock");
      setDeleting(null);
      await invalidateStock();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const raw = all.filter((p) => p.kind === "raw_material");
  const finished = all.filter((p) => p.kind === "finished");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Manufacturing · raw material → finished goods</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Production</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Record each batch: raw materials used + labour/overhead ÷ units produced = cost per unit. The finished product's MRP follows from that cost.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setAdding("raw_material")} data-testid="mfg-add-raw-button"><Plus className="size-4" /> Raw material</Button>
          <Button variant="outline" onClick={() => setAdding("finished")} data-testid="mfg-add-finished-button"><Plus className="size-4" /> Finished product</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="mfg-kpis">
        {[
          ["Raw material stock", m(raw.reduce((a, r) => a + r.closing_value, 0)), `${raw.length} materials`, "mfg-kpi-raw"],
          ["Finished stock", m(finished.reduce((a, r) => a + r.closing_value, 0)), `${qty(finished.reduce((a, r) => a + r.closing_qty, 0))} units on hand`, "mfg-kpi-finished"],
          ["Produced this month", qty(produced.reduce((a, p) => a + p.qty, 0)), `${monthBatches.length} batches`, "mfg-kpi-produced"],
          ["Material used this month", m(usage.reduce((a, u) => a + u.cost, 0)), `${usage.length} materials`, "mfg-kpi-used"],
        ].map(([label, value, sub, id]) => (
          <div key={id} className="rounded-xl border border-emerald-500/20 bg-[#06281E]/60 p-4" data-testid={id}>
            <p className="text-xs uppercase tracking-wider text-emerald-200/80">{label}</p>
            <p className="mt-2 font-mono text-xl tabular-nums" data-testid={`${id}-value`}>{value}</p>
            <p className="mt-1 text-xs text-emerald-300/80">{sub}</p>
          </div>
        ))}
      </div>

      <ProductionForm products={all} settings={settings} today={today} />

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-heading text-xl font-semibold">Usage &amp; production</h2>
          <label className="space-y-1 text-xs text-muted-foreground">
            Month
            <Input type="month" value={activeMonth} onChange={(e) => setMonth(e.target.value)} className="w-[180px]" data-testid="mfg-month-input" />
          </label>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="border-b border-border px-4 py-2.5 text-sm font-medium">Total raw material used</div>
            <Table data-testid="mfg-usage-table">
              <TableHeader>
                <TableRow><TableHead>Material</TableHead><TableHead className="text-right">Used</TableHead><TableHead className="text-right">Cost</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {usage.length === 0 && <TableRow><TableCell colSpan={3} className="py-8 text-center text-muted-foreground">No usage this month.</TableCell></TableRow>}
                {usage.map((u) => (
                  <TableRow key={u.code} data-testid={`mfg-usage-${u.code}`}>
                    <TableCell><span className="font-mono text-xs text-sky-300">{u.code}</span> {u.name}</TableCell>
                    <TableCell className={num}>{qty(u.qty)} <span className="text-[10px] text-muted-foreground">{u.unit}</span></TableCell>
                    <TableCell className={num}>{m(u.cost)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="border-b border-border px-4 py-2.5 text-sm font-medium">Products produced</div>
            <Table data-testid="mfg-produced-table">
              <TableHeader>
                <TableRow><TableHead>Product</TableHead><TableHead className="text-right">Produced</TableHead><TableHead className="text-right">Avg cost</TableHead><TableHead className="text-right">MRP now</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {produced.length === 0 && <TableRow><TableCell colSpan={4} className="py-8 text-center text-muted-foreground">Nothing produced this month.</TableCell></TableRow>}
                {produced.map((p) => (
                  <TableRow key={p.id} data-testid={`mfg-produced-${p.code}`}>
                    <TableCell><span className="font-mono text-xs text-sky-300">{p.code}</span> {p.name}</TableCell>
                    <TableCell className={num}>{qty(p.qty)} <span className="text-[10px] text-muted-foreground">{p.unit}</span></TableCell>
                    <TableCell className={num}>{m(p.qty ? p.cost / p.qty : 0)}</TableCell>
                    <TableCell className={cn(num, "text-emerald-400")}>{m(all.find((x) => x.id === p.id)?.mrp ?? 0)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-heading text-xl font-semibold">Batches</h2>
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table data-testid="mfg-batches-table">
            <TableHeader>
              <TableRow className="bg-muted/60 hover:bg-muted/60">
                <TableHead>Date</TableHead><TableHead>Finished product</TableHead><TableHead className="text-right">Qty</TableHead>
                <TableHead>Materials</TableHead><TableHead className="text-right">Material</TableHead><TableHead className="text-right">Labour + overhead</TableHead>
                <TableHead className="text-right">Cost / unit</TableHead><TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {monthBatches.length === 0 && (
                <TableRow><TableCell colSpan={8} className="py-10 text-center text-muted-foreground" data-testid="mfg-batches-empty">{batches.isLoading ? "Loading…" : "No batches this month."}</TableCell></TableRow>
              )}
              {monthBatches.map((b) => (
                <TableRow key={b.id} className="even:bg-muted/30" data-testid={`mfg-batch-${b.id}`}>
                  <TableCell className="font-mono text-xs">{b.date}</TableCell>
                  <TableCell><span className="font-mono text-xs text-sky-300">{b.finished_code}</span> {b.finished_name}</TableCell>
                  <TableCell className={num}>{qty(b.qty_produced)}</TableCell>
                  <TableCell className="max-w-[280px] text-xs text-muted-foreground">{b.materials.map((u) => `${u.code} ${qty(u.qty)}${u.unit}`).join(", ")}</TableCell>
                  <TableCell className={num}>{m(b.material_cost)}</TableCell>
                  <TableCell className={num}>{m(b.labour_cost + b.overhead_cost)}</TableCell>
                  <TableCell className={cn(num, "font-medium")}>{m(b.unit_cost)}</TableCell>
                  <TableCell>
                    <Button size="icon-sm" variant="ghost" onClick={() => setDeleting(b)} data-testid={`mfg-batch-delete-${b.id}`}><Trash2 className="size-4 text-red-400" /></Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <ProductDialog
        open={adding !== null}
        onOpenChange={(o) => !o && setAdding(null)}
        product={null}
        settings={settings}
        defaults={{ division: "manufacturing", kind: adding ?? "raw_material", unit: adding === "raw_material" ? "kg" : "pcs" }}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Undo this batch?"
        description="The raw materials go back into stock and the produced quantity is removed."
        confirmLabel="Undo batch"
        pending={del.isPending}
        onConfirm={() => deleting && del.mutate(deleting.id)}
      />
    </div>
  );
}

function ProductionForm({ products, settings, today }: { products: StockRow[]; settings: Settings; today: string }) {
  const [finishedId, setFinishedId] = useState("");
  const [qtyProduced, setQtyProduced] = useState<number | null>(null);
  const [lines, setLines] = useState([newLine()]);
  const [labour, setLabour] = useState<number | null>(0);
  const [overhead, setOverhead] = useState<number | null>(0);
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const [svcs, setSvcs] = useState<ServiceCost[]>([]);
  const [auto, setAuto] = useState(true);
  const m = (n: number) => money(n, settings.currency);
  const r3 = (n: number) => Math.round(n * 1000) / 1000;

  const fillFromRecipe = (fid: string, q: number | null, force = false) => {
    const r = products.find((p) => p.id === fid)?.recipe;
    if (!r || (!auto && !force)) return;
    setAuto(true);
    setLines(r.materials.map((ml) => ({ key: `m${k++}`, product_id: ml.product_id, qty: q ? r3(ml.qty_per_unit * q) : null })));
    setLabour(q ? Math.round(r.labour_per_unit * q * 100) / 100 : 0);
    setOverhead(q ? Math.round(r.overhead_per_unit * q * 100) / 100 : 0);
  };
  const saveRecipe = useMutation({
    mutationFn: () => {
      const q = qtyProduced ?? 0;
      return apiPatch<StockRow>(`/products/${finishedId}`, {
        recipe: {
          materials: lines.filter((l) => l.product_id && (l.qty ?? 0) > 0).map((l) => ({ product_id: l.product_id, qty_per_unit: r3((l.qty ?? 0) / q) })),
          labour_per_unit: Math.round(((labour ?? 0) / q) * 100) / 100,
          overhead_per_unit: Math.round(((overhead ?? 0) / q) * 100) / 100,
        },
      });
    },
    onSuccess: async (p) => {
      toast.success(`Recipe saved for ${p.code} — next time just enter the units`);
      await invalidateStock();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const finishedList = products.filter((p) => p.kind === "finished");
  const materialList = products
    .filter((p) => p.kind !== "finished" && p.id !== finishedId)
    .sort((a, b) => Number(b.kind === "raw_material") - Number(a.kind === "raw_material"));
  const finished = products.find((p) => p.id === finishedId);
  const materialCost = lines.reduce((a, l) => a + (products.find((p) => p.id === l.product_id)?.base_cost ?? 0) * (l.qty ?? 0), 0);
  const svcCost = svcs.reduce((a, s) => a + (s.amount || 0), 0);
  const total = materialCost + (labour ?? 0) + (overhead ?? 0) + svcCost;
  const unitCost = qtyProduced ? total / qtyProduced : 0;
  const mrpPreview = finished ? computeMrp({ ...finished, base_cost: unitCost }, settings) : null;

  const save = useMutation({
    mutationFn: (body: ProductionCreate) => apiPost<ProductionBatch>("/production", body),
    onSuccess: async (b) => {
      toast.success(`Produced ${qty(b.qty_produced)} × ${b.finished_code} at ${m(b.unit_cost)} each`);
      setQtyProduced(null);
      setLines([newLine()]);
      setNote("");
      await invalidateStock();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!finishedId) return void toast.error("Choose the finished product");
    if (!qtyProduced || qtyProduced <= 0) return void toast.error("Enter how many units were produced");
    const mats = lines.filter((l) => l.product_id && (l.qty ?? 0) > 0);
    if (!mats.length) return void toast.error("Add at least one raw material with a quantity");
    save.mutate({
      date: date || today || null,
      finished_product_id: finishedId,
      qty_produced: qtyProduced,
      materials: mats.map((l) => ({ product_id: l.product_id, qty: l.qty ?? 0 })),
      labour_cost: labour ?? 0,
      overhead_cost: overhead ?? 0,
      services: svcs.filter((s) => s.category.trim() && s.amount > 0),
      note,
    });
    setSvcs([]);
  };

  return (
    <form onSubmit={submit} className="grid gap-5 rounded-xl border border-border bg-card p-5 lg:grid-cols-[1fr_300px]" data-testid="production-form">
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Factory className="size-4 text-emerald-400" />
          <h2 className="font-heading text-lg font-semibold">New production batch</h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-[1fr_140px_160px]">
          <div className="space-y-1.5">
            <Label>Finished product</Label>
            <Select value={finishedId} onValueChange={(v: string) => { setFinishedId(v); fillFromRecipe(v, qtyProduced, true); }}>
              <SelectTrigger className="w-full" data-testid="production-finished-select">
                <SelectValue>{(v) => { const p = products.find((x) => x.id === v); return p ? `${p.code} · ${p.name}` : "Choose…"; }}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {finishedList.length === 0 && <div className="px-2 py-1.5 text-xs text-muted-foreground">Add a finished product first</div>}
                {finishedList.map((p) => <SelectItem key={p.id} value={p.id} data-testid={`production-finished-${p.code}`}>{p.code} · {p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pr-qty">Units produced</Label>
            <NumInput id="pr-qty" value={qtyProduced} onChange={(v) => { setQtyProduced(v); fillFromRecipe(finishedId, v); }} data-testid="production-qty-input" />
            {finished?.recipe && (
              <p className="text-[11px] text-emerald-300" data-testid="production-recipe-hint">
                {auto ? "Filled from recipe" : "Edited — "}
                {!auto && <button type="button" className="underline" onClick={() => fillFromRecipe(finishedId, qtyProduced, true)} data-testid="production-refill-recipe">refill from recipe</button>}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pr-date">Date</Label>
            <Input id="pr-date" type="date" value={date || today} onChange={(e) => setDate(e.target.value)} data-testid="production-date-input" />
          </div>
        </div>
        <div className="space-y-2">
          <Label>Raw materials used</Label>
          {lines.map((l, i) => {
            const p = products.find((x) => x.id === l.product_id);
            const over = p ? (l.qty ?? 0) > p.closing_qty : false;
            return (
              <div key={l.key} className="flex flex-wrap items-center gap-2" data-testid={`production-material-row-${i}`}>
                <Select value={l.product_id} onValueChange={(v: string) => { setAuto(false); setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, product_id: v } : x))); }}>
                  <SelectTrigger className="min-w-[240px] flex-1" data-testid={`production-material-select-${i}`}>
                    <SelectValue>{(v) => { const x = products.find((pp) => pp.id === v); return x ? `${x.code} · ${x.name}` : "Choose material…"; }}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {materialList.map((x) => (
                      <SelectItem key={x.id} value={x.id} data-testid={`production-material-option-${x.code}`}>
                        {x.code} · {x.name} ({qty(x.closing_qty)} {x.unit})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <NumInput value={l.qty} onChange={(v) => { setAuto(false); setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, qty: v } : x))); }} placeholder="Qty" className={cn("w-[100px]", over && "border-red-500")} data-testid={`production-material-qty-${i}`} />
                <span className="w-10 text-xs text-muted-foreground">{p?.unit ?? ""}</span>
                <span className="w-24 text-right font-mono text-xs tabular-nums">{p ? m(p.base_cost * (l.qty ?? 0)) : ""}</span>
                <Button type="button" size="icon-sm" variant="ghost" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : ls))} data-testid={`production-material-remove-${i}`}>
                  <X className="size-4" />
                </Button>
                {over && <span className="w-full text-xs text-red-400">Only {qty(p?.closing_qty ?? 0)} {p?.unit} in stock</span>}
              </div>
            );
          })}
          <Button type="button" size="sm" variant="outline" onClick={() => setLines((ls) => [...ls, newLine()])} data-testid="production-add-material-button">
            <Plus className="size-4" /> Add material
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="ml-2 text-emerald-300"
            disabled={!finishedId || !qtyProduced || !lines.some((l) => l.product_id && (l.qty ?? 0) > 0) || saveRecipe.isPending}
            onClick={() => saveRecipe.mutate()}
            data-testid="production-save-recipe-button"
          >
            Save as recipe (per unit)
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="pr-lab">Labour cost (batch)</Label>
            <NumInput id="pr-lab" value={labour} onChange={setLabour} data-testid="production-labour-input" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pr-ovh">Overhead (batch)</Label>
            <NumInput id="pr-ovh" value={overhead} onChange={setOverhead} data-testid="production-overhead-input" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pr-note">Note</Label>
            <Input id="pr-note" value={note} onChange={(e) => setNote(e.target.value)} data-testid="production-note-input" />
          </div>
        </div>
        <div className="space-y-2" data-testid="production-services">
          <Label>Services & other costs (polishing, transport, stitching…)</Label>
          {svcs.map((s, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <Input list="svc-cats" value={s.category} onChange={(e) => setSvcs((l) => l.map((x, j) => (j === i ? { ...x, category: e.target.value } : x)))} placeholder="Service" className="h-8 w-36" data-testid={`production-service-category-${i}`} />
              <Input value={s.provider} onChange={(e) => setSvcs((l) => l.map((x, j) => (j === i ? { ...x, provider: e.target.value } : x)))} placeholder="Provider" className="h-8 w-36" data-testid={`production-service-provider-${i}`} />
              <NumInput value={s.amount} onChange={(v) => setSvcs((l) => l.map((x, j) => (j === i ? { ...x, amount: v ?? 0 } : x)))} placeholder="Cost" className="h-8 w-24" data-testid={`production-service-amount-${i}`} />
              <NumInput value={s.paid} onChange={(v) => setSvcs((l) => l.map((x, j) => (j === i ? { ...x, paid: v ?? 0 } : x)))} placeholder="Paid" className="h-8 w-24" data-testid={`production-service-paid-${i}`} />
              <span className="text-xs text-muted-foreground">due {m(Math.max(0, (s.amount || 0) - (s.paid || 0)))}</span>
            </div>
          ))}
          <datalist id="svc-cats">{["Labour", "Transportation", "Stitching", "Polishing", "Installation", "Other"].map((c) => <option key={c} value={c} />)}</datalist>
          <Button type="button" size="sm" variant="outline" onClick={() => setSvcs((l) => [...l, { category: "", provider: "", amount: 0, paid: 0 }])} data-testid="production-add-service"><Plus className="size-4" /> Add service cost</Button>
        </div>
      </div>
      <div className="flex flex-col justify-between gap-4 rounded-lg border border-emerald-500/20 bg-[#06281E]/50 p-4">
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between"><dt className="text-muted-foreground">Materials</dt><dd className="font-mono" data-testid="production-preview-material">{m(materialCost)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Labour + overhead</dt><dd className="font-mono">{m((labour ?? 0) + (overhead ?? 0))}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Services</dt><dd className="font-mono" data-testid="production-preview-services">{m(svcCost)}</dd></div>
          <div className="flex justify-between border-t border-border pt-2 font-medium"><dt>Total batch cost</dt><dd className="font-mono" data-testid="production-preview-total">{m(total)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Cost per unit</dt><dd className="font-mono text-lg" data-testid="production-preview-unit-cost">{m(unitCost)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">MRP at this cost</dt><dd className="font-mono text-lg text-emerald-400" data-testid="production-preview-mrp">{mrpPreview ? m(mrpPreview.mrp) : "—"}</dd></div>
          {mrpPreview && <p className="text-right text-[11px] text-muted-foreground">{mrpPreview.label}</p>}
        </dl>
        <Button type="submit" className="w-full bg-emerald-600 text-white hover:bg-emerald-500" disabled={save.isPending} data-testid="production-submit-button">
          {save.isPending ? "Saving…" : "Save batch"}
        </Button>
      </div>
    </form>
  );
}

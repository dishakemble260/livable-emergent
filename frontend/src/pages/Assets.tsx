import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Archive, Barcode, Download, FileSpreadsheet, MapPin, Plus, Search } from "lucide-react";
import { fileToBase64 } from "@/lib/format";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BulkBar } from "@/components/BulkBar";
import { LocationDialog } from "@/components/BulkDialogs";
import { NumInput } from "@/components/NumInput";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import { errorMessage, money } from "@/lib/format";
import { useSettings } from "@/lib/queries";
import { queryClient } from "@/lib/queryClient";
import type { Asset, AssetIn, AssetKind, BulkActionResult, ExcelParseResult } from "@/lib/types";
import { cn } from "@/lib/utils";

const ASSET_CATS = ["Tool box", "Carpet", "Showroom display", "Artifact", "Fabric sample", "Wallpaper sample", "Other"];
const CATALOG_CATS = ["Fabric catalog", "Wallpaper catalog", "Curtain catalog", "Furniture catalog", "Blinds catalog"];
const blank = (kind: AssetKind): AssetIn => ({ kind, code: "", name: "", category: "", location: "", related: "", qty: 1, value: 0, note: "" });
const refresh = () => queryClient.invalidateQueries({ queryKey: ["assets"] });

/** Business-owned assets and sample catalogs — separate from stock for sale. */
export default function Assets() {
  const { settings } = useSettings();
  const navigate = useNavigate();
  const assets = useQuery({ queryKey: ["assets"], queryFn: () => apiGet<Asset[]>("/assets") });
  const [kind, setKind] = useState<AssetKind>("asset");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<{ form: AssetIn; id?: string } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [locOpen, setLocOpen] = useState(false);
  const all = assets.data ?? [];
  const rows = all.filter((a) => a.kind === kind && a.status === "active" && (!q.trim() || `${a.code} ${a.name} ${a.category} ${a.related} ${a.location}`.toLowerCase().includes(q.trim().toLowerCase())));
  const ids = [...selected];

  const save = useMutation({
    mutationFn: () => (editing?.id ? apiPatch<Asset>(`/assets/${editing.id}`, editing.form) : apiPost<Asset>("/assets", editing!.form)),
    onSuccess: async (a) => {
      toast.success(`${a.code} saved`);
      setEditing(null);
      await refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const bulk = useMutation({
    mutationFn: () => apiPost<BulkActionResult>("/assets/bulk-action", { ids, action: "archive" }),
    onSuccess: async (r) => {
      toast.success(`${r.changed} discontinued — see Discontinued to restore`);
      setSelected(new Set());
      await refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const fileRef = useRef<HTMLInputElement>(null);
  const [importRows, setImportRows] = useState<AssetIn[] | null>(null);
  const parse = useMutation({
    mutationFn: async (file: File) => apiPost<ExcelParseResult>("/import/parse", { filename: file.name, file_base64: await fileToBase64(file) }),
    onSuccess: (r) => {
      const pick = (row: Record<string, unknown>, ...names: string[]) => {
        const col = r.columns.find((c) => names.includes(c.trim().toLowerCase()));
        const v = col ? row[col] : "";
        return v === null || v === undefined ? "" : String(v).trim();
      };
      const items = r.rows.map((row): AssetIn => {
        const type = pick(row, "type", "kind").toLowerCase();
        return {
          kind: type.startsWith("cat") ? "catalog" : "asset", code: pick(row, "code"), name: pick(row, "name", "asset", "catalog"),
          category: pick(row, "category"), location: pick(row, "location"), related: pick(row, "related codes", "related", "fabric codes"),
          qty: Number(pick(row, "qty", "quantity")) || 1, value: Number(pick(row, "value", "purchase value")) || 0, note: pick(row, "note", "notes"),
        };
      }).filter((i) => i.name);
      if (!items.length) return void toast.error("No rows with a Name column found — use the sample template");
      setImportRows(items);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const importSave = useMutation({
    mutationFn: () => apiPost<{ created: number; codes: string[] }>("/assets/bulk", { items: importRows }),
    onSuccess: async (r) => {
      toast.success(`${r.created} assets / catalogs imported`);
      setImportRows(null);
      await refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const f = editing?.form;
  const setF = (p: Partial<AssetIn>) => setEditing((e) => (e ? { ...e, form: { ...e.form, ...p } } : e));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Asset management</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Assets & catalogs</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Tool boxes, carpets, display pieces, samples and catalogs the business owns — not for sale. Each gets a unique code and barcode.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="/assets-template.csv" download className={buttonVariants({ variant: "ghost" })} data-testid="asset-template-link"><Download className="size-4" /> Template</a>
          <input ref={fileRef} type="file" accept=".xlsx,.xlsm,.csv" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) parse.mutate(file); e.target.value = ""; }} data-testid="asset-import-file" />
          <Button size="lg" variant="secondary" className="need-stock_edit" disabled={parse.isPending} onClick={() => fileRef.current?.click()} data-testid="asset-import-button"><FileSpreadsheet className="size-4" /> Import Excel</Button>
          <Button size="lg" className="need-stock_edit" onClick={() => setEditing({ form: blank(kind) })} data-testid="asset-add-button"><Plus className="size-4" /> Add {kind}</Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-lg border border-border bg-card p-1">
          {(["asset", "catalog"] as const).map((k) => (
            <button key={k} type="button" onClick={() => { setKind(k); setSelected(new Set()); }} className={cn("rounded-md px-3 py-1.5 text-sm transition-colors duration-150", kind === k ? "bg-secondary" : "text-muted-foreground hover:text-foreground")} data-testid={`asset-tab-${k}`}>
              {k === "asset" ? "Assets" : "Catalogs"} <span className="ml-1 font-mono text-[11px] text-muted-foreground">{all.filter((a) => a.kind === k && a.status === "active").length}</span>
            </button>
          ))}
        </div>
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search code, name, category, fabric codes" className="pl-9" data-testid="asset-search-input" />
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table data-testid="assets-table">
          <TableHeader>
            <TableRow className="bg-muted/60 hover:bg-muted/60">
              <TableHead className="w-8" />
              <TableHead>Code</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>{kind === "catalog" ? "Related fabrics / products" : "Qty"}</TableHead>
              <TableHead>Location</TableHead>
              <TableHead className="owner-only text-right">Value</TableHead>
              <TableHead className="w-16" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow><TableCell colSpan={8} className="py-12 text-center text-muted-foreground" data-testid="assets-empty">{assets.isLoading ? "Loading…" : `No ${kind === "asset" ? "assets" : "catalogs"} yet.`}</TableCell></TableRow>
            )}
            {rows.map((a) => (
              <TableRow key={a.id} className={cn("even:bg-muted/30", selected.has(a.id) && "bg-primary/10")} data-testid={`asset-row-${a.code}`}>
                <TableCell><Checkbox checked={selected.has(a.id)} onCheckedChange={() => toggle(a.id)} data-testid={`asset-select-${a.code}`} /></TableCell>
                <TableCell className="font-mono text-sm text-sky-300">{a.code}</TableCell>
                <TableCell className="font-medium">{a.name}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{a.category}</TableCell>
                <TableCell className="text-sm">{kind === "catalog" ? <span className="font-mono text-xs">{a.related || "—"}</span> : a.qty}</TableCell>
                <TableCell className="text-sm">{a.location || "—"}</TableCell>
                <TableCell className="owner-only text-right font-mono text-sm">{a.value ? money(a.value, settings.currency) : "—"}</TableCell>
                <TableCell><Button size="sm" variant="ghost" className="need-stock_edit" onClick={() => setEditing({ id: a.id, form: { kind: a.kind, code: a.code, name: a.name, category: a.category, location: a.location, related: a.related, qty: a.qty, value: a.value, note: a.note } })} data-testid={`asset-edit-${a.code}`}>Edit</Button></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <BulkBar count={selected.size} onClear={() => setSelected(new Set())} testid="assets-bulk-bar">
        <Button size="sm" variant="secondary" onClick={() => navigate("/labels", { state: { ids, kind: "asset" } })} data-testid="assets-bulk-labels"><Barcode className="size-4" /> Labels</Button>
        <Button size="sm" variant="secondary" className="need-stock_edit" onClick={() => setLocOpen(true)} data-testid="assets-bulk-location"><MapPin className="size-4" /> Location</Button>
        <Button size="sm" variant="secondary" className="need-stock_edit" disabled={bulk.isPending} onClick={() => bulk.mutate()} data-testid="assets-bulk-discontinue"><Archive className="size-4" /> Discontinue</Button>
      </BulkBar>
      {locOpen && <LocationDialog ids={ids} endpoint="/assets/bulk-action" locations={settings.locations ?? []} onClose={() => setLocOpen(false)} onDone={() => { setLocOpen(false); setSelected(new Set()); }} />}

      {importRows && (
        <Dialog open onOpenChange={(o) => !o && setImportRows(null)}>
          <DialogContent className="max-h-[85vh] overflow-y-auto overflow-x-hidden sm:max-w-xl" data-testid="asset-import-dialog">
            <DialogHeader><DialogTitle>Import {importRows.length} rows</DialogTitle></DialogHeader>
            <p className="text-sm text-muted-foreground">Check the rows below. Blank codes are generated; duplicate codes stop the whole import so nothing is half-saved.</p>
            <div className="space-y-1 text-sm">
              {importRows.slice(0, 50).map((r, i) => (
                <div key={i} className="flex gap-2 border-b border-border/50 py-1" data-testid={`asset-import-row-${i}`}>
                  <span className="w-16 text-xs uppercase text-muted-foreground">{r.kind}</span>
                  <span className="w-24 font-mono text-xs">{r.code || "auto"}</span>
                  <span className="min-w-0 flex-1 truncate">{r.name}</span>
                  <span className="max-w-[35%] truncate text-xs text-muted-foreground">{r.category}</span>
                </div>
              ))}
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setImportRows(null)}>Cancel</Button>
              <Button onClick={() => importSave.mutate()} disabled={importSave.isPending} data-testid="asset-import-save">Import</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {f && (
        <Dialog open onOpenChange={(o) => !o && setEditing(null)}>
          <DialogContent className="sm:max-w-lg" data-testid="asset-dialog">
            <DialogHeader><DialogTitle>{editing?.id ? `Edit ${f.code}` : `Add ${f.kind}`}</DialogTitle></DialogHeader>
            <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); if (f.name.trim()) save.mutate(); }}>
              <div className="space-y-1.5"><Label>Code</Label><Input value={f.code} onChange={(e) => setF({ code: e.target.value })} placeholder="Auto" className="font-mono" data-testid="asset-code-input" /></div>
              <div className="space-y-1.5"><Label>Name</Label><Input value={f.name} onChange={(e) => setF({ name: e.target.value })} data-testid="asset-name-input" /></div>
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Input list="asset-cats" value={f.category} onChange={(e) => setF({ category: e.target.value })} placeholder="Pick or type" data-testid="asset-category-input" />
                <datalist id="asset-cats">{(f.kind === "catalog" ? CATALOG_CATS : ASSET_CATS).map((c) => <option key={c} value={c} />)}</datalist>
              </div>
              <div className="space-y-1.5">
                <Label>Location</Label>
                <Input list="asset-locs" value={f.location} onChange={(e) => setF({ location: e.target.value })} data-testid="asset-location-input" />
                <datalist id="asset-locs">{(settings.locations ?? []).map((c) => <option key={c} value={c} />)}</datalist>
              </div>
              {f.kind === "catalog" ? (
                <div className="col-span-2 space-y-1.5"><Label>Related fabric / product codes</Label><Input value={f.related} onChange={(e) => setF({ related: e.target.value })} placeholder="e.g. LDS014, LDS015" className="font-mono" data-testid="asset-related-input" /></div>
              ) : (
                <div className="space-y-1.5"><Label>Quantity</Label><NumInput value={f.qty} onChange={(v) => setF({ qty: v ?? 0 })} data-testid="asset-qty-input" /></div>
              )}
              <div className="owner-only space-y-1.5"><Label>Purchase value</Label><NumInput value={f.value} onChange={(v) => setF({ value: v ?? 0 })} data-testid="asset-value-input" /></div>
              <div className="col-span-2 space-y-1.5"><Label>Note</Label><Input value={f.note} onChange={(e) => setF({ note: e.target.value })} data-testid="asset-note-input" /></div>
              <DialogFooter className="col-span-2">
                <Button type="button" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                <Button type="submit" disabled={save.isPending || !f.name.trim()} data-testid="asset-save-button">Save</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}


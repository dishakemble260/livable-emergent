import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Archive, Barcode, MapPin, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import type { Asset, AssetIn, AssetKind, BulkActionResult } from "@/lib/types";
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
        <Button size="lg" className="need-stock_edit" onClick={() => setEditing({ form: blank(kind) })} data-testid="asset-add-button"><Plus className="size-4" /> Add {kind}</Button>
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

      {f && (
        <Dialog open onOpenChange={(o) => !o && setEditing(null)}>
          <DialogContent data-testid="asset-dialog">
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


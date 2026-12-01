import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { MessageCircle, PackageCheck, Plus, Send, ShoppingCart, Trash2, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { NumInput } from "@/components/NumInput";
import { apiDelete, apiPost } from "@/lib/api";
import { DIVISION_LABELS } from "@/lib/divisions";
import { errorMessage, money, qty } from "@/lib/format";
import { invalidateStock, useProducts, usePurchaseOrders, useSettings, useSuppliers } from "@/lib/queries";
import type { OkResult, PurchaseOrder, PurchaseOrderCreate, Settings, StockRow , ReceiveIn } from "@/lib/types";
import { cn } from "@/lib/utils";
import { waPhone } from "@/pages/OrderBill";

const num = "text-right font-mono tabular-nums";
const NO_SUPPLIER = "Supplier not set";

interface Draft {
  supplier: string;
  phone: string;
  note: string;
  lines: { product_id: string; qty: number | null; rate: number | null }[];
}

/** Reorder up to twice the alert level (at least 1). */
const suggestQty = (r: StockRow) => Math.max(1, Math.ceil((r.min_stock ?? 0) * 2 - r.closing_qty));

export function poWhatsappLink(po: PurchaseOrder, s: Settings): string {
  const text = [
    `*Purchase order ${po.po_no}*`,
    `From: ${s.shop_name}${s.shop_phone ? ` (${s.shop_phone})` : ""}`,
    `Date: ${po.date}`,
    "",
    `Dear ${po.supplier}, please send:`,
    ...po.lines.map((l, i) => `${i + 1}. ${l.name}${l.code ? ` [${l.code}]` : ""} — ${qty(l.qty)} ${l.unit}`),
    po.note ? `\nNote: ${po.note}` : "",
    "",
    "Please confirm availability and delivery date. Thank you!",
  ].filter((x, i, a) => x !== "" || a[i - 1] !== "").join("\n");
  return `https://wa.me/${waPhone(po.supplier_phone)}?text=${encodeURIComponent(text)}`;
}

export default function PurchaseOrders() {
  const { settings } = useSettings();
  const products = useProducts();
  const pos = usePurchaseOrders();
  const suppliers = useSuppliers();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [receiveId, setReceiveId] = useState<PurchaseOrder | null>(null);
  const [deleteId, setDeleteId] = useState<PurchaseOrder | null>(null);
  const m = (n: number) => money(n, settings.currency);
  const rows = products.data && !products.isError ? products.data : [];
  const list = pos.data && !pos.isError ? pos.data : [];
  const supplierList = suppliers.data ?? [];
  const phoneFor = (name: string) => supplierList.find((s) => s.name.toLowerCase() === name.trim().toLowerCase())?.phone ?? "";

  // products already on an open (not yet received) order
  const onOrder = new Set(list.filter((p) => p.status === "sent" || p.status === "partial").flatMap((p) => p.lines.map((l) => l.product_id)));
  const cancelPo = useMutation({
    mutationFn: (po: PurchaseOrder) => apiPost<PurchaseOrder>(`/purchase-orders/${po.id}/cancel`),
    onSuccess: async (po) => {
      toast.success(`${po.po_no} cancelled — goods already received stay in stock`);
      await invalidateStock();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const low = rows.filter((r) => r.low_stock);
  const groups = new Map<string, StockRow[]>();
  for (const r of low) {
    const key = r.supplier?.trim() || NO_SUPPLIER;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }

  const openDraft = (supplier: string, items: StockRow[]) => {
    const name = supplier === NO_SUPPLIER ? "" : supplier;
    setDraft({ supplier: name, phone: phoneFor(name), note: "", lines: items.map((r) => ({ product_id: r.id, qty: suggestQty(r), rate: r.base_cost })) });
  };

  const receive = useMutation({
    mutationFn: ({ po, body }: { po: PurchaseOrder; body: ReceiveIn }) => apiPost<PurchaseOrder>(`/purchase-orders/${po.id}/receive`, body),
    onSuccess: async (po) => {
      toast.success(po.status === "partial" ? `${po.po_no} partly received — rest still on order` : `${po.po_no} received — stock added`);
      setReceiveId(null);
      await invalidateStock();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (po: PurchaseOrder) => apiDelete<OkResult>(`/purchase-orders/${po.id}`),
    onSuccess: async () => {
      toast.success("Purchase order deleted");
      setDeleteId(null);
      await invalidateStock();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Low stock → supplier order</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Purchase orders</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Items below their alert level are grouped by supplier. Make an order, send it on WhatsApp in one tap, and mark it received when the goods arrive — the stock is added automatically.
          </p>
        </div>
        <Button size="lg" variant="secondary" onClick={() => setDraft({ supplier: "", phone: "", note: "", lines: [] })} data-testid="po-new-blank-button">
          <Plus className="size-4" /> Blank order
        </Button>
      </div>

      <section className="space-y-3" data-testid="po-suggestions">
        <h2 className="font-heading text-xl font-semibold">Reorder now <span className="font-mono text-sm text-red-300" data-testid="po-low-count">{low.length}</span></h2>
        {!low.length && (
          <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground" data-testid="po-no-low">
            {products.isLoading ? "Loading…" : "Nothing is below its low-stock level. Set \"Low-stock alert at\" on a product to get suggestions here."}
          </p>
        )}
        <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          {[...groups.entries()].map(([supplier, items]) => (
            <div key={supplier} className="flex flex-col rounded-xl border border-red-500/25 bg-[#2a0b0b]/40 p-4" data-testid={`po-group-${supplier.replace(/\W+/g, "-").toLowerCase()}`}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className={cn("font-medium", supplier === NO_SUPPLIER && "text-muted-foreground italic")}>{supplier}</p>
                <span className="text-xs text-muted-foreground">{items.length} item{items.length === 1 ? "" : "s"}</span>
              </div>
              <div className="flex-1 space-y-1.5">
                {items.map((r) => (
                  <div key={r.id} className="flex justify-between gap-3 text-sm" data-testid={`po-low-item-${r.code}`}>
                    <span className="truncate">
                      <span className="font-mono text-xs text-sky-300">{r.code}</span> {r.name}
                      <span className="ml-1.5 text-xs text-muted-foreground">{DIVISION_LABELS[r.division]}</span>
                      {onOrder.has(r.id) && <span className="ml-1.5 rounded border border-amber-500/40 px-1 text-[10px] text-amber-300">on order</span>}
                    </span>
                    <span className="shrink-0 font-mono text-xs text-red-300">{qty(r.closing_qty)} / {qty(r.min_stock ?? 0)} {r.unit}</span>
                  </div>
                ))}
              </div>
              <Button className="mt-3 self-start" size="sm" onClick={() => openDraft(supplier, items)} data-testid={`po-create-${supplier.replace(/\W+/g, "-").toLowerCase()}`}>
                <ShoppingCart className="size-4" /> Create order
              </Button>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-heading text-xl font-semibold">Orders sent</h2>
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table data-testid="po-table">
            <TableHeader>
              <TableRow className="bg-muted/60 hover:bg-muted/60">
                <TableHead>PO</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead>Items</TableHead>
                <TableHead className="text-right">Value (cost)</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!list.length && (
                <TableRow><TableCell colSpan={6} className="py-10 text-center text-muted-foreground" data-testid="po-empty">{pos.isLoading ? "Loading…" : "No purchase orders yet."}</TableCell></TableRow>
              )}
              {list.map((po) => (
                <TableRow key={po.id} className="even:bg-muted/30" data-testid={`po-row-${po.po_no}`}>
                  <TableCell>
                    <div className="font-mono text-sm text-sky-300">{po.po_no}</div>
                    <div className="font-mono text-xs text-muted-foreground">{po.date}</div>
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">{po.supplier}</div>
                    {po.supplier_phone && <div className="font-mono text-xs text-muted-foreground">{po.supplier_phone}</div>}
                  </TableCell>
                  <TableCell className="max-w-[320px] text-xs text-muted-foreground">
                    {po.lines.map((l) => `${l.name} × ${qty(l.qty)} ${l.unit}`).join(", ")}
                  </TableCell>
                  <TableCell className={num}>{m(po.total)}</TableCell>
                  <TableCell data-testid={`po-status-${po.po_no}`}>
                    <span className={cn("rounded border px-1.5 py-0.5 text-xs", po.status === "received" ? "border-emerald-500/40 text-emerald-300" : po.status === "cancelled" ? "border-border text-muted-foreground" : po.status === "partial" ? "border-sky-500/40 text-sky-300" : "border-amber-500/40 text-amber-300")}>
                      {po.status === "received" ? `received ${po.received_on}` : po.status === "partial" ? "partly received" : po.status === "sent" ? "ordered" : "cancelled"}
                    </span>
                    {po.supplier_bills?.length > 0 && <div className="mt-1 font-mono text-[10px] text-muted-foreground" data-testid={`po-bills-${po.po_no}`}>bill {po.supplier_bills.map((b) => b.bill_no).join(", ")}</div>}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <a href={poWhatsappLink(po, settings)} target="_blank" rel="noreferrer" className={buttonVariants({ size: "xs", variant: "secondary" })} data-testid={`po-whatsapp-${po.po_no}`}>
                        <MessageCircle className="size-3.5" /> WhatsApp
                      </a>
                      {(po.status === "sent" || po.status === "partial") && (
                        <>
                          <Button size="xs" variant="secondary" onClick={() => setReceiveId(po)} data-testid={`po-receive-${po.po_no}`}>
                            <PackageCheck className="size-3.5" /> Receive
                          </Button>
                          <Button size="xs" variant="ghost" onClick={() => cancelPo.mutate(po)} disabled={cancelPo.isPending} data-testid={`po-cancel-${po.po_no}`}>Cancel</Button>
                        </>
                      )}
                      {po.status === "sent" && (
                        <Button size="icon-xs" variant="ghost" onClick={() => setDeleteId(po)} data-testid={`po-delete-${po.po_no}`} aria-label="Delete">
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <PoDialog draft={draft} setDraft={setDraft} products={rows} settings={settings} suppliers={supplierList.map((s) => s.name)} phoneFor={phoneFor} />
      {receiveId && <ReceiveDialog po={receiveId} pending={receive.isPending} onClose={() => setReceiveId(null)} onSave={(body) => receive.mutate({ po: receiveId, body })} />}
      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={(o) => !o && setDeleteId(null)}
        title={`Delete ${deleteId?.po_no ?? ""}?`}
        description="The order is removed. Stock is not affected."
        confirmLabel="Delete"
        onConfirm={() => deleteId && remove.mutate(deleteId)}
        pending={remove.isPending}
      />
    </div>
  );
}

function PoDialog({ draft, setDraft, products, settings, suppliers, phoneFor }: {
  draft: Draft | null; setDraft: (d: Draft | null) => void; products: StockRow[]; settings: Settings; suppliers: string[]; phoneFor: (n: string) => string;
}) {
  const [adding, setAdding] = useState("");
  const m = (n: number) => money(n, settings.currency);
  const byId = new Map(products.map((p) => [p.id, p]));
  const set = (patch: Partial<Draft>) => draft && setDraft({ ...draft, ...patch });
  const setLine = (i: number, patch: Partial<Draft["lines"][number]>) =>
    draft && set({ lines: draft.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  const total = draft ? draft.lines.reduce((a, l) => a + (l.qty ?? 0) * (l.rate ?? 0), 0) : 0;

  const save = useMutation({
    mutationFn: ({ d }: { d: Draft; win: Window | null }) => {
      const body: PurchaseOrderCreate = {
        supplier: d.supplier.trim(), supplier_phone: d.phone.trim(), note: d.note,
        lines: d.lines.map((l) => ({ product_id: l.product_id, qty: l.qty ?? 0, rate: l.rate })),
      };
      return apiPost<PurchaseOrder>("/purchase-orders", body);
    },
    onSuccess: async (po, { win }) => {
      toast.success(`${po.po_no} saved`);
      if (win) win.location.href = poWhatsappLink(po, settings);
      setDraft(null);
      await invalidateStock();
    },
    onError: (e, { win }) => {
      win?.close();
      toast.error(errorMessage(e));
    },
  });

  const submit = (send: boolean) => {
    if (!draft) return;
    if (!draft.supplier.trim()) return void toast.error("Enter the supplier's name");
    if (!draft.lines.length) return void toast.error("Add at least one item");
    if (draft.lines.some((l) => !l.qty || l.qty <= 0)) return void toast.error("Every item needs a quantity");
    const win = send ? window.open("", "_blank") : null; // opened on the tap so it isn't blocked as a pop-up
    save.mutate({ d: draft, win });
  };

  return (
    <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
      <DialogContent className="sm:max-w-2xl" data-testid="po-dialog">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">New purchase order</DialogTitle>
          <DialogDescription>Quantities are suggested to bring each item back to twice its alert level. Change anything before sending.</DialogDescription>
        </DialogHeader>
        {draft && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="po-supplier">Supplier</Label>
                <Input id="po-supplier" list="po-supplier-list" value={draft.supplier}
                  onChange={(e) => set({ supplier: e.target.value, phone: draft.phone || phoneFor(e.target.value) })}
                  data-testid="po-supplier-input" />
                <datalist id="po-supplier-list">{suppliers.map((s) => <option key={s} value={s} />)}</datalist>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="po-phone">Supplier WhatsApp number</Label>
                <Input id="po-phone" value={draft.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="10-digit mobile" className="font-mono" data-testid="po-phone-input" />
              </div>
            </div>
            <div className="max-h-[300px] overflow-y-auto rounded-lg border border-border">
              <Table data-testid="po-lines-table">
                <TableHeader>
                  <TableRow className="bg-muted/60 hover:bg-muted/60">
                    <TableHead>Item</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Rate</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!draft.lines.length && <TableRow><TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">Add items below.</TableCell></TableRow>}
                  {draft.lines.map((l, i) => {
                    const p = byId.get(l.product_id);
                    return (
                      <TableRow key={l.product_id} data-testid={`po-line-${p?.code ?? i}`}>
                        <TableCell>
                          <div className="text-sm">{p?.name ?? "—"}</div>
                          <div className="font-mono text-xs text-muted-foreground">{p?.code} · on hand {qty(p?.closing_qty ?? 0)} {p?.unit}</div>
                        </TableCell>
                        <TableCell className="text-right"><NumInput value={l.qty} onChange={(v) => setLine(i, { qty: v })} className="ml-auto h-8 w-[80px] text-right font-mono" data-testid={`po-line-qty-${p?.code ?? i}`} /></TableCell>
                        <TableCell className="text-right"><NumInput value={l.rate} onChange={(v) => setLine(i, { rate: v })} className="ml-auto h-8 w-[90px] text-right font-mono" data-testid={`po-line-rate-${p?.code ?? i}`} /></TableCell>
                        <TableCell className={num}>{m((l.qty ?? 0) * (l.rate ?? 0))}</TableCell>
                        <TableCell>
                          <Button size="icon-xs" variant="ghost" onClick={() => set({ lines: draft.lines.filter((_, j) => j !== i) })} data-testid={`po-line-remove-${p?.code ?? i}`} aria-label="Remove">
                            <X className="size-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={adding} onValueChange={(v: string) => {
                const p = byId.get(v);
                if (p && !draft.lines.some((l) => l.product_id === v)) set({ lines: [...draft.lines, { product_id: v, qty: p.min_stock ? suggestQty(p) : 1, rate: p.base_cost }] });
                setAdding("");
              }}>
                <SelectTrigger className="w-[300px]" data-testid="po-add-product-select"><SelectValue placeholder="Add another product…" /></SelectTrigger>
                <SelectContent>
                  {products.filter((p) => !draft.lines.some((l) => l.product_id === p.id)).map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.code} · {p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="ml-auto font-mono text-sm" data-testid="po-dialog-total">Total {m(total)}</span>
            </div>
            <Textarea value={draft.note} onChange={(e) => set({ note: e.target.value })} placeholder="Note for the supplier (optional) — e.g. deliver by Saturday" rows={2} data-testid="po-note-input" />
          </div>
        )}
        <DialogFooter className="gap-2">
          <Button variant="secondary" disabled={save.isPending} onClick={() => submit(false)} data-testid="po-save-button">Save only</Button>
          <Button disabled={save.isPending} onClick={() => submit(true)} data-testid="po-save-send-button">
            <Send className="size-4" /> Save &amp; send on WhatsApp
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReceiveDialog({ po, pending, onClose, onSave }: { po: PurchaseOrder; pending: boolean; onClose: () => void; onSave: (b: ReceiveIn) => void }) {
  const [q, setQ] = useState<Record<string, number | null>>(() => Object.fromEntries(po.lines.map((l) => [l.product_id, Math.max(0, l.qty - (l.received_qty || 0))])));
  const [bill, setBill] = useState({ no: "", date: "", amount: null as number | null });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg" data-testid="po-receive-dialog">
        <DialogHeader>
          <DialogTitle>Receive goods · {po.po_no}</DialogTitle>
          <DialogDescription>Enter what actually arrived. Only received quantities are added to stock; the rest stays on order.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {po.lines.map((l) => (
            <div key={l.product_id} className="flex items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{l.name} <span className="text-xs text-muted-foreground">ordered {l.qty} · got {l.received_qty || 0}</span></span>
              <NumInput value={q[l.product_id] ?? null} onChange={(v) => setQ((s) => ({ ...s, [l.product_id]: v }))} className="h-8 w-24" data-testid={`po-receive-qty-${l.code}`} />
              <span className="w-10 text-xs text-muted-foreground">{l.unit}</span>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Input value={bill.no} onChange={(e) => setBill({ ...bill, no: e.target.value })} placeholder="Supplier bill no." data-testid="po-receive-bill-no" />
          <Input type="date" value={bill.date} onChange={(e) => setBill({ ...bill, date: e.target.value })} data-testid="po-receive-bill-date" />
          <NumInput value={bill.amount} onChange={(v) => setBill({ ...bill, amount: v })} placeholder="Bill amount" data-testid="po-receive-bill-amount" />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Close</Button>
          <Button disabled={pending} onClick={() => onSave({ lines: po.lines.map((l) => ({ product_id: l.product_id, qty: q[l.product_id] ?? 0 })), supplier_bill_no: bill.no, supplier_bill_date: bill.date, bill_amount: bill.amount ?? 0 })} data-testid="po-receive-save">Add to stock</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

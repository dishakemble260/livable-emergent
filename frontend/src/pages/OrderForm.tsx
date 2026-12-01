import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileSignature, Plus, Save, ShieldAlert, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NumInput } from "@/components/NumInput";
import { PaymentModeSelect } from "@/components/PaymentModeSelect";
import { ApiError, apiGet, apiPost } from "@/lib/api";
import { DIVISION_LABELS, DIVISIONS, UNITS } from "@/lib/divisions";
import { errorMessage, money, qty as fmtQty } from "@/lib/format";
import { invalidateStock, useCurrentCompany, useProducts, useSettings, useToday } from "@/lib/queries";
import type { CustomerProfile, Order, OrderGoodsIn, PaymentMode, OrderPrefill, OrderServiceIn, Quotation, ServiceDivision } from "@/lib/types";
import { cn } from "@/lib/utils";

let k = 0;
const key = () => `l${k++}`;
type GoodsLine = OrderGoodsIn & { key: string };
type ServiceLine = OrderServiceIn & { key: string };
const blankGoods = (): GoodsLine => ({ key: key(), product_id: "", qty: 1, discount_pct: 0 });
const blankService = (): ServiceLine => ({ key: key(), division: "fabric", service_type: "Stitching", qty: 1, unit: "mtr", rate: 0, discount_pct: 0, labour_cost: 0, note: "" });

export default function OrderForm() {
  const navigate = useNavigate();
  const prefill = (useLocation().state ?? null) as OrderPrefill | null;
  const { settings } = useSettings();
  const products = useProducts();
  const today = useToday().data?.date ?? "";
  const all = (products.data && !products.isError ? products.data : []).filter((p) => !p.archived);
  const { company } = useCurrentCompany();
  const isAdmin = company?.role === "admin";
  const profiles = useQuery({ queryKey: ["customer-profiles"], queryFn: () => apiGet<CustomerProfile[]>("/customer-profiles") });
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [discCat, setDiscCat] = useState("");
  const [lossConfirm, setLossConfirm] = useState<string | null>(null);
  const [validTill, setValidTill] = useState("");
  const [customer, setCustomer] = useState("");
  const [phone, setPhone] = useState("");
  const [date, setDate] = useState("");
  const [advance, setAdvance] = useState<number | null>(0);
  const [advanceMode, setAdvanceMode] = useState<PaymentMode>("cash");
  const [note, setNote] = useState(prefill?.note ?? "");
  const [dueDate, setDueDate] = useState("");
  const [gst, setGst] = useState({ on: false, mode: "inclusive" as "inclusive" | "exclusive", igst: false, gstin: "" });
  const [goods, setGoods] = useState<GoodsLine[]>(() => (prefill?.goods?.length ? prefill.goods.map((g) => ({ ...g, key: key() })) : [blankGoods()]));
  const [services, setServices] = useState<ServiceLine[]>(() => (prefill ? (prefill.services ?? []).map((s) => ({ ...s, key: key() })) : [blankService()]));
  const m = (n: number) => money(n, settings.currency);

  const setG = (kk: string, p: Partial<GoodsLine>) => setGoods((ls) => ls.map((l) => (l.key === kk ? { ...l, ...p } : l)));
  const setS = (kk: string, p: Partial<ServiceLine>) => setServices((ls) => ls.map((l) => (l.key === kk ? { ...l, ...p } : l)));

  const goodsCalc = goods.map((g) => {
    const p = all.find((x) => x.id === g.product_id);
    const gross = (p?.mrp ?? 0) * g.qty;
    const disc = (gross * g.discount_pct) / 100;
    const over = !!p && g.discount_pct > 0 && (p.max_discount_allowed > 0 || isAdmin) && g.discount_pct > p.max_discount_allowed + 1e-9;
    const loss = !!p && isAdmin && p.base_cost > 0 && g.discount_pct > p.loss_discount_pct + 1e-9;
    return { p, gross, disc, amount: gross - disc, over, loss };
  });
  const findProfile = (ph: string) => {
    const digits = ph.replace(/\D/g, "");
    const hit = digits.length >= 10 ? (profiles.data ?? []).find((c) => c.phone.replace(/\D/g, "").endsWith(digits.slice(-10))) : undefined;
    setProfile(hit ?? null);
    if (!hit) return;
    if (!customer.trim()) setCustomer(hit.name);
    if (hit.registered && hit.gstin) setGst((g) => ({ ...g, on: true, gstin: hit.gstin }));
    if (hit.discount_category) applyDiscCat(hit.discount_category);
    toast.success(`${hit.name} found${hit.registered ? ` · GST registered ${hit.gstin}` : " · not GST registered"}`);
  };
  const applyDiscCat = (name: string) => {
    setDiscCat(name);
    const pct = settings.discount_categories?.find((d) => d.name === name)?.pct ?? 0;
    setGoods((ls) => ls.map((l) => ({ ...l, discount_pct: pct })));
  };
  const svcCalc = services.map((s) => {
    const gross = s.qty * s.rate;
    const disc = (gross * s.discount_pct) / 100;
    return { gross, disc, amount: gross - disc };
  });
  const goodsTotal = goodsCalc.reduce((a, c) => a + c.amount, 0);
  const svcTotal = svcCalc.filter((_, i) => services[i].service_type.trim() && services[i].qty > 0 && services[i].rate > 0).reduce((a, c) => a + c.amount, 0);
  const discTotal = goodsCalc.reduce((a, c) => a + c.disc, 0) + svcCalc.reduce((a, c) => a + c.disc, 0);
  const grand = goodsTotal + svcTotal;

  const payload = (allowLoss: boolean) => ({
        customer_name: customer,
        customer_phone: phone,
        date: date || today || null,
        goods: goods.filter((g) => g.product_id && g.qty > 0).map(({ product_id, qty, discount_pct }) => ({ product_id, qty, discount_pct })),
        services: services
          .filter((s) => s.service_type.trim() && s.qty > 0 && s.rate > 0)
          .map(({ division, service_type, qty, unit, rate, discount_pct, labour_cost, note: n }) => ({ division, service_type, qty, unit, rate, discount_pct, labour_cost, note: n })),
        advance_paid: advance ?? 0,
        advance_mode: advanceMode,
        note,
        due_date: dueDate,
        gst_invoice: gst.on,
        gst_mode: gst.mode,
        igst: gst.igst,
        customer_gstin: gst.gstin,
        discount_category: discCat,
        allow_loss: allowLoss,
      });
  const quote = useMutation({
    mutationFn: () => apiPost<Quotation>("/quotations", { ...payload(false), advance_paid: 0, valid_till: validTill }),
    onSuccess: (q) => {
      toast.success(`Quotation ${q.quote_no} saved — stock not touched`);
      navigate(`/quotations/${q.id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const save = useMutation({
    mutationFn: (allowLoss: boolean) => apiPost<Order>("/orders", payload(allowLoss)),
    onSuccess: async (o) => {
      toast.success(`Bill ${o.bill_no} saved — stock updated`);
      await invalidateStock();
      navigate(`/orders/${o.id}`);
    },
    onError: (e) => {
      const msg = errorMessage(e);
      if (e instanceof ApiError && e.status === 409 && msg.startsWith("LOSS") && isAdmin) setLossConfirm(msg);
      else toast.error(msg);
    },
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer.trim()) return void toast.error("Enter the customer's name");
    const over = goodsCalc.find((c, i) => c.p && goods[i].qty > c.p.closing_qty);
    if (over?.p) return void toast.error(`Only ${fmtQty(over.p.closing_qty)} ${over.p.unit} of ${over.p.code} in stock`);
    if (grand <= 0) return void toast.error("Add at least one item or service with a price");
    if (gst.on && profile?.registered && !gst.gstin.trim()) return void toast.error("This customer is GST registered — enter the GSTIN");
    const loss = goodsCalc.find((c) => c.loss);
    if (loss?.p) return void setLossConfirm(`${loss.p.code} would sell below its base cost (break-even ${loss.p.loss_discount_pct}% discount).`);
    save.mutate(false);
  };

  return (
    <form onSubmit={submit} className="space-y-6" data-testid="order-form">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Customer bill</p>
        <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">New bill</h1>
      </div>

      <div className="grid gap-3 rounded-xl border border-border bg-card p-5 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-1.5">
          <Label htmlFor="of-cust">Customer name</Label>
          <Input id="of-cust" value={customer} onChange={(e) => setCustomer(e.target.value)} data-testid="order-customer-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="of-phone">WhatsApp / phone</Label>
          <Input id="of-phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} onBlur={() => findProfile(phone)} placeholder="10-digit mobile" data-testid="order-phone-input" />
          {profile && <p className="text-[11px] text-sky-300" data-testid="order-customer-profile">{profile.registered ? `GST registered · ${profile.gstin}` : "Saved customer · not GST registered"}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="of-date">Date</Label>
          <Input id="of-date" type="date" value={date || today} onChange={(e) => setDate(e.target.value)} data-testid="order-date-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="of-note">Note</Label>
          <Input id="of-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Measurements, colour…" data-testid="order-note-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="of-due">Ready-by date (optional)</Label>
          <Input id="of-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} data-testid="order-due-date-input" />
        </div>
        <div className="space-y-1.5">
          <Label>Customer type (discount)</Label>
          <Select value={discCat || "__none"} onValueChange={(v: string) => (v === "__none" ? setDiscCat("") : applyDiscCat(v))}>
            <SelectTrigger className="w-full" data-testid="order-discount-category"><SelectValue>{(v) => (v === "__none" ? "No category" : String(v))}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="__none">No category</SelectItem>
              {(settings.discount_categories ?? []).map((d) => <SelectItem key={d.name} value={d.name} data-testid={`order-discount-category-${d.name}`}>{d.name} · {d.pct}%</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:col-span-2 lg:col-span-3" data-testid="order-gst-controls">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={gst.on} onCheckedChange={(c) => setGst((g) => ({ ...g, on: c === true }))} data-testid="order-gst-checkbox" />
            GST tax invoice
          </label>
          {gst.on && (
            <>
              <div className="flex rounded-lg border border-border p-0.5">
                {(["inclusive", "exclusive"] as const).map((md) => (
                  <button key={md} type="button" aria-pressed={gst.mode === md} onClick={() => setGst((g) => ({ ...g, mode: md }))} className={cn("rounded-md px-2.5 py-1 text-xs transition-colors duration-150", gst.mode === md ? "bg-primary text-primary-foreground" : "text-muted-foreground")} data-testid={`order-gst-mode-${md}`}>
                    {md === "inclusive" ? "Prices include GST" : "Add GST on top"}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={gst.igst} onCheckedChange={(c) => setGst((g) => ({ ...g, igst: c === true }))} data-testid="order-igst-checkbox" />
                IGST (out of state)
              </label>
              <Input value={gst.gstin} onChange={(e) => setGst((g) => ({ ...g, gstin: e.target.value.toUpperCase() }))} placeholder={profile?.registered ? "GSTIN (required)" : "GSTIN — leave empty if unregistered (B2C)"} className="h-8 w-[260px] font-mono text-xs" data-testid="order-customer-gstin-input" />
              <span className="text-[11px] text-muted-foreground" data-testid="order-gst-type">{gst.gstin.trim() ? "B2B tax invoice" : "B2C (unregistered customer)"}</span>
            </>
          )}
        </div>
      </div>

      <section className="space-y-2 rounded-xl border border-border bg-card p-5">
        <h2 className="font-heading text-lg font-semibold">Items sold</h2>
        {goods.map((g, i) => {
          const c = goodsCalc[i];
          const over = c.p ? g.qty > c.p.closing_qty : false;
          return (
            <div key={g.key} className="flex flex-wrap items-center gap-2" data-testid={`order-goods-row-${i}`}>
              <Select value={g.product_id} onValueChange={(v: string) => setG(g.key, { product_id: v })}>
                <SelectTrigger className="min-w-[260px] flex-1" data-testid={`order-goods-product-${i}`}>
                  <SelectValue>{(v) => { const p = all.find((x) => x.id === v); return p ? `${p.code} · ${p.name}` : "Choose item…"; }}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {all.filter((p) => p.closing_qty > 0 && p.kind !== "raw_material").map((p) => (
                    <SelectItem key={p.id} value={p.id} data-testid={`order-goods-option-${p.code}`}>
                      {p.code} · {p.name} — {m(p.mrp)}/{p.unit} ({fmtQty(p.closing_qty)} left)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <NumInput value={g.qty} onChange={(v) => setG(g.key, { qty: v ?? 0 })} className={cn("w-[90px]", over && "border-red-500")} aria-label="Quantity" data-testid={`order-goods-qty-${i}`} />
              <span className="w-10 text-xs text-muted-foreground">{c.p?.unit ?? ""}</span>
              <NumInput value={g.discount_pct} onChange={(v) => setG(g.key, { discount_pct: v ?? 0 })} className={cn("w-[80px]", c.loss ? "border-red-500" : c.over && "border-amber-500")} aria-label="Discount %" placeholder="Disc %" data-testid={`order-goods-discount-${i}`} />
              <span className="text-xs text-muted-foreground">% off</span>
              <span className="w-28 text-right font-mono text-sm tabular-nums" data-testid={`order-goods-amount-${i}`}>{m(c.amount)}</span>
              <Button type="button" size="icon-sm" variant="ghost" onClick={() => setGoods((ls) => ls.filter((l) => l.key !== g.key))} data-testid={`order-goods-remove-${i}`}><X className="size-4" /></Button>
              {c.p && (
                <div className="basis-full pl-1 text-[11px] text-muted-foreground" data-testid={`order-goods-split-${i}`}>
                  HSN {c.p.hsn || "—"} · {m(c.p.selling_pre_gst)} + GST {c.p.gst_rate}% = {m(c.p.mrp)}
                  {isAdmin && <> · margin {m(c.p.owner_margin_value)} · architect {m(c.p.architect_value)}</>}
                  {c.p.max_discount_allowed > 0 && <> · max discount {c.p.max_discount_allowed}%{g.discount_pct > 0 && g.discount_pct <= c.p.max_discount_allowed ? ` (${Math.round((c.p.max_discount_allowed - g.discount_pct) * 100) / 100}% left)` : ""}</>}
                  {c.loss ? <span className="ml-2 text-red-400" data-testid={`order-goods-loss-${i}`}>below cost!</span> : c.over ? <span className="ml-2 text-amber-300" data-testid={`order-goods-over-${i}`}>above allowed discount</span> : null}
                </div>
              )}
            </div>
          );
        })}
        <Button type="button" size="sm" variant="outline" onClick={() => setGoods((ls) => [...ls, blankGoods()])} data-testid="order-add-goods-button"><Plus className="size-4" /> Add item</Button>
      </section>

      <section className="space-y-2 rounded-xl border border-border bg-card p-5">
        <h2 className="font-heading text-lg font-semibold">Services (stitching / installation)</h2>
        {services.map((s, i) => (
          <div key={s.key} className="flex flex-wrap items-center gap-2" data-testid={`order-service-row-${i}`}>
            <Select value={s.division} onValueChange={(v: string) => setS(s.key, { division: v as ServiceDivision, ...(v === "wallpaper" ? { service_type: "Installation", unit: "sqft" } : v === "fabric" ? { service_type: "Stitching", unit: "mtr" } : {}) })}>
              <SelectTrigger className="w-[140px]" data-testid={`order-service-division-${i}`}>
                <SelectValue>{(v) => DIVISION_LABELS[v as ServiceDivision]}</SelectValue>
              </SelectTrigger>
              <SelectContent>{DIVISIONS.map((d) => <SelectItem key={d} value={d}>{DIVISION_LABELS[d]}</SelectItem>)}</SelectContent>
            </Select>
            <Input value={s.service_type} onChange={(e) => setS(s.key, { service_type: e.target.value })} className="w-[150px]" aria-label="Service" data-testid={`order-service-type-${i}`} />
            <NumInput value={s.qty} onChange={(v) => setS(s.key, { qty: v ?? 0 })} className="w-[80px]" aria-label="Work quantity" data-testid={`order-service-qty-${i}`} />
            <Select value={s.unit} onValueChange={(v: string) => setS(s.key, { unit: v })}>
              <SelectTrigger className="w-[84px]" data-testid={`order-service-unit-${i}`}><SelectValue>{(v) => String(v)}</SelectValue></SelectTrigger>
              <SelectContent>{UNITS.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
            </Select>
            <span className="text-xs text-muted-foreground">@</span>
            <NumInput value={s.rate} onChange={(v) => setS(s.key, { rate: v ?? 0 })} className="w-[90px]" aria-label="Rate" placeholder="Rate" data-testid={`order-service-rate-${i}`} />
            <NumInput value={s.discount_pct} onChange={(v) => setS(s.key, { discount_pct: v ?? 0 })} className="w-[70px]" aria-label="Discount %" data-testid={`order-service-discount-${i}`} />
            <span className="text-xs text-muted-foreground">% off · labour</span>
            <NumInput value={s.labour_cost} onChange={(v) => setS(s.key, { labour_cost: v ?? 0 })} className="w-[80px]" aria-label="Labour cost" data-testid={`order-service-labour-${i}`} />
            <span className="w-28 text-right font-mono text-sm tabular-nums" data-testid={`order-service-amount-${i}`}>{m(svcCalc[i].amount)}</span>
            <Button type="button" size="icon-sm" variant="ghost" onClick={() => setServices((ls) => ls.filter((l) => l.key !== s.key))} data-testid={`order-service-remove-${i}`}><X className="size-4" /></Button>
          </div>
        ))}
        <Button type="button" size="sm" variant="outline" onClick={() => setServices((ls) => [...ls, blankService()])} data-testid="order-add-service-button"><Plus className="size-4" /> Add service</Button>
        <p className="text-xs text-muted-foreground">Labour cost is not printed on the bill; it is used for your service profit.</p>
      </section>

      <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-border bg-card p-5">
        <dl className="grid grid-cols-2 gap-x-8 gap-y-1 text-sm sm:grid-cols-4">
          <div><dt className="text-xs text-muted-foreground">Items</dt><dd className="font-mono" data-testid="order-goods-total">{m(goodsTotal)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Services</dt><dd className="font-mono" data-testid="order-service-total">{m(svcTotal)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Discount</dt><dd className="font-mono text-amber-300">{m(discTotal)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Bill total{gst.on && gst.mode === "exclusive" ? " (before GST)" : ""}</dt><dd className="font-mono text-lg font-medium text-emerald-400" data-testid="order-grand-total">{m(grand)}</dd></div>
        </dl>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="of-adv">Advance paid</Label>
            <div className="flex gap-2">
              <NumInput id="of-adv" value={advance} onChange={setAdvance} className="w-[120px]" data-testid="order-advance-input" />
              <PaymentModeSelect value={advanceMode} onChange={setAdvanceMode} testid="order-advance-mode" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="of-valid">Quote valid till</Label>
            <Input id="of-valid" type="date" value={validTill} onChange={(e) => setValidTill(e.target.value)} className="w-[150px]" data-testid="order-valid-till-input" />
          </div>
          <Button type="button" size="lg" variant="secondary" disabled={quote.isPending} onClick={() => { if (!customer.trim()) return void toast.error("Enter the customer's name"); if (grand <= 0) return void toast.error("Add at least one item or service with a price"); quote.mutate(); }} data-testid="order-save-quote-button">
            <FileSignature className="size-4" /> Save as quotation
          </Button>
          <Button type="submit" size="lg" disabled={save.isPending} data-testid="order-save-button">
            <Save className="size-4" /> {save.isPending ? "Saving…" : "Save invoice"}
          </Button>
        </div>
      </div>
      {lossConfirm && (
        <Dialog open onOpenChange={(o) => !o && setLossConfirm(null)}>
          <DialogContent data-testid="loss-confirm-dialog">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><ShieldAlert className="size-5 text-red-400" /> Selling below cost</DialogTitle>
              <DialogDescription>{lossConfirm.replace(/^LOSS: /, "")}</DialogDescription>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">{isAdmin ? "As owner/admin you can approve this loss. Your approval is saved in the change history." : "Only the owner/admin can approve a sale below cost. Reduce the discount."}</p>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setLossConfirm(null)} data-testid="loss-cancel-button">Change discount</Button>
              {isAdmin && <Button variant="destructive" onClick={() => { setLossConfirm(null); save.mutate(true); }} data-testid="loss-approve-button">Approve loss and save</Button>}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </form>
  );
}

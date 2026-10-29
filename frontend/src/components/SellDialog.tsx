import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NumInput } from "@/components/NumInput";
import { apiPost } from "@/lib/api";
import { errorMessage, money, qty as fmtQty } from "@/lib/format";
import { round2 } from "@/lib/pricing";
import { invalidateStock, useToday } from "@/lib/queries";
import type { Sale, StockRow } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: StockRow | null; // null = pick a product in the form
  products: StockRow[];
  currency: string;
}

export function SellDialog({ open, onOpenChange, product, products, currency }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" data-testid="sell-dialog">
        {open && (
          <SellForm
            key={product?.id ?? "pick"}
            product={product}
            products={products}
            currency={currency}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

interface FormProps {
  product: StockRow | null;
  products: StockRow[];
  currency: string;
  onDone: () => void;
}

function SellForm({ product, products, currency, onDone }: FormProps) {
  const today = useToday().data?.date ?? "";
  const [productId, setProductId] = useState(product?.id ?? "");
  const selected = products.find((p) => p.id === productId) ?? product;
  const [qty, setQty] = useState<number | null>(1);
  const [date, setDate] = useState(today);
  const [price, setPrice] = useState<number | null>(product?.mrp ?? null);
  const [disc, setDisc] = useState<number | null>(0);
  const [note, setNote] = useState("");
  const m = (n: number) => money(n, currency);

  const pick = (id: string) => {
    setProductId(id);
    const p = products.find((x) => x.id === id);
    if (p) {
      setPrice(p.mrp);
      setDisc(0);
    }
  };
  const onDisc = (d: number | null) => {
    setDisc(d);
    if (selected) setPrice(round2(selected.mrp * (1 - (d ?? 0) / 100)));
  };
  const onPrice = (v: number | null) => {
    setPrice(v);
    if (selected && selected.mrp) setDisc(v === null ? null : round2(((selected.mrp - v) / selected.mrp) * 100));
  };

  const save = useMutation({
    mutationFn: () =>
      apiPost<Sale>("/sales", {
        product_id: selected?.id,
        qty,
        date: date || null,
        selling_price: price,
        note,
      }),
    onSuccess: async (s) => {
      toast.success(`Sold ${fmtQty(s.qty)} × ${s.product_code} for ${m(s.revenue)}`);
      await invalidateStock();
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const q = qty ?? 0;
  const p = price ?? 0;
  const over = selected ? q > selected.closing_qty : false;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return void toast.error("Choose a product");
    if (q <= 0) return void toast.error("Quantity must be more than 0");
    if (price === null || price < 0) return void toast.error("Enter a selling price");
    save.mutate();
  };
  const available = products.filter((x) => x.closing_qty > 0 || x.id === productId);

  return (
    <form onSubmit={submit} className="space-y-5">
      <DialogHeader>
        <DialogTitle className="font-heading text-xl">Record sale</DialogTitle>
        <DialogDescription>Enter a discount % or the actual selling price — the other updates itself.</DialogDescription>
      </DialogHeader>

      {product ? (
        <div className="rounded-lg border border-border bg-muted/40 p-3" data-testid="sell-product-info">
          <div className="font-mono text-xs text-sky-300">{product.code}</div>
          <div className="font-medium">{product.name}</div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <Label>Product</Label>
          <Select value={productId} onValueChange={pick}>
            <SelectTrigger className="w-full" data-testid="sell-product-select">
              <SelectValue>
                {(v) => {
                  const x = products.find((pp) => pp.id === v);
                  return x ? `${x.code} · ${x.name}` : "Choose a product";
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {available.map((x) => (
                <SelectItem key={x.id} value={x.id} data-testid={`sell-product-option-${x.code}`}>
                  {x.code} · {x.name} ({fmtQty(x.closing_qty)} {x.unit} left)
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {selected && (
        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-md bg-muted/50 p-2">
            <div className="text-muted-foreground">MRP</div>
            <div className="font-mono text-sm" data-testid="sell-mrp">{m(selected.mrp)}</div>
          </div>
          <div className="rounded-md bg-muted/50 p-2">
            <div className="text-muted-foreground">Base cost</div>
            <div className="font-mono text-sm">{m(selected.base_cost)}</div>
          </div>
          <div className="rounded-md bg-muted/50 p-2">
            <div className="text-muted-foreground">In stock</div>
            <div className="font-mono text-sm" data-testid="sell-available">{fmtQty(selected.closing_qty)} {selected.unit}</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="sf-qty">Quantity{selected ? ` (${selected.unit})` : ""}</Label>
          <NumInput id="sf-qty" value={qty} onChange={setQty} className={cn(over && "border-red-500")} data-testid="sell-qty-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sf-date">Date</Label>
          <Input id="sf-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} data-testid="sell-date-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sf-disc">Discount %</Label>
          <NumInput id="sf-disc" value={disc} onChange={onDisc} data-testid="sell-discount-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sf-price">Selling price / {selected?.unit ?? "unit"}</Label>
          <NumInput id="sf-price" value={price} onChange={onPrice} data-testid="sell-price-input" />
        </div>
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="sf-note">Note (optional)</Label>
          <Input id="sf-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Customer, bill no…" data-testid="sell-note-input" />
        </div>
      </div>

      {selected && (
        <div className="grid grid-cols-3 gap-2 rounded-lg border border-border p-3 text-sm">
          <div>
            <div className="text-xs text-muted-foreground">Total</div>
            <div className="font-mono" data-testid="sell-total-preview">{m(p * q)}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Discount</div>
            <div className="font-mono text-amber-300" data-testid="sell-discount-preview">{m((selected.mrp - p) * q)}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Profit</div>
            <div className={cn("font-mono", (p - selected.base_cost) * q >= 0 ? "text-emerald-400" : "text-red-400")} data-testid="sell-profit-preview">
              {m((p - selected.base_cost) * q)}
            </div>
          </div>
        </div>
      )}
      {over && <p className="text-sm text-red-400" data-testid="sell-over-warning">Only {fmtQty(selected?.closing_qty ?? 0)} left in stock.</p>}

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone} data-testid="sell-cancel-button">Cancel</Button>
        <Button type="submit" disabled={save.isPending || over} className="bg-emerald-600 text-white hover:bg-emerald-500" data-testid="sell-submit-button">
          {save.isPending ? "Saving…" : "Record sale"}
        </Button>
      </DialogFooter>
    </form>
  );
}

import { useState } from "react";
import { Link } from "react-router-dom";
import { Download, Landmark } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiDownload } from "@/lib/api";
import { PurchaseRegisterCard } from "@/components/PurchaseRegisterCard";
import { errorMessage } from "@/lib/format";
import { NumInput } from "@/components/NumInput";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { money, qty } from "@/lib/format";
import { useGstMonth, useGstYear, useSettings, useToday } from "@/lib/queries";
import type { GstTotals } from "@/lib/types";
import { cn } from "@/lib/utils";

const num = "text-right font-mono tabular-nums";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const label = (p: string) => `${MONTHS[Number(p.slice(5)) - 1]} ${p.slice(0, 4)}`;

export default function GstReport() {
  const { settings } = useSettings();
  const today = useToday().data?.date ?? "";
  const [year, setYear] = useState<number | null>(null);
  const [month, setMonth] = useState("");
  const activeYear = year ?? (today ? Number(today.slice(0, 4)) : null);
  const activeMonth = month || (activeYear && today ? (String(activeYear) === today.slice(0, 4) ? today.slice(0, 7) : `${activeYear}-12`) : "");
  const yr = useGstYear(activeYear);
  const mo = useGstMonth(activeMonth);
  const rep = yr.data && !yr.isError ? yr.data : undefined;
  const det = mo.data && !mo.isError ? mo.data : undefined;
  const m = (n: number) => money(n, settings.currency);

  const cells = (t: GstTotals) => (
    <>
      <TableCell className={num}>{t.invoices}</TableCell>
      <TableCell className={num}>{m(t.taxable)}</TableCell>
      <TableCell className={num}>{m(t.cgst)}</TableCell>
      <TableCell className={num}>{m(t.sgst)}</TableCell>
      <TableCell className={num}>{m(t.igst)}</TableCell>
      <TableCell className={cn(num, "font-medium text-emerald-400")}>{m(t.tax)}</TableCell>
      <TableCell className={num}>{m(t.invoice_value)}</TableCell>
    </>
  );

  const tiles = det
    ? [
        { id: "cgst", label: "CGST", value: det.totals.cgst, tone: "border-sky-500/25 bg-[#082333]" },
        { id: "sgst", label: "SGST", value: det.totals.sgst, tone: "border-blue-500/25 bg-[#0c1a3a]" },
        { id: "igst", label: "IGST", value: det.totals.igst, tone: "border-fuchsia-500/25 bg-[#22092a]" },
        { id: "total", label: "Total GST", value: det.totals.tax, tone: "border-emerald-500/25 bg-[#06281E]" },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Tax invoices · for GST filing</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">GST summary</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            CGST, SGST and IGST collected on your tax invoices each month. Download the month as Excel (summary, invoice list and HSN summary) for your filing.
          </p>
        </div>
        <div className="flex items-end gap-2">
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Year</p>
            <NumInput value={activeYear} onChange={(v) => { setYear(v); setMonth(""); }} className="w-[100px] font-mono" data-testid="gst-year-input" />
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table data-testid="gst-year-table">
          <TableHeader>
            <TableRow className="bg-muted/60 hover:bg-muted/60">
              <TableHead>Month</TableHead>
              <TableHead className="text-right">Invoices</TableHead>
              <TableHead className="text-right">Taxable value</TableHead>
              <TableHead className="text-right">CGST</TableHead>
              <TableHead className="text-right">SGST</TableHead>
              <TableHead className="text-right">IGST</TableHead>
              <TableHead className="text-right">Total GST</TableHead>
              <TableHead className="text-right">Invoice value</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!rep && (
              <TableRow>
                <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">{yr.isError ? "GST summary could not be loaded." : "Loading…"}</TableCell>
              </TableRow>
            )}
            {rep?.months.map((t) => (
              <TableRow
                key={t.period}
                onClick={() => setMonth(t.period)}
                className={cn("cursor-pointer transition-colors duration-150", t.period === activeMonth ? "bg-primary/10 hover:bg-primary/15" : "even:bg-muted/30", !t.invoices && "text-muted-foreground")}
                data-testid={`gst-month-row-${t.period}`}
              >
                <TableCell className="font-medium">{label(t.period)}</TableCell>
                {cells(t)}
              </TableRow>
            ))}
          </TableBody>
          {rep && (
            <TableFooter>
              <TableRow className="font-medium" data-testid="gst-year-totals">
                <TableCell>Total {rep.year}</TableCell>
                {cells(rep.totals)}
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>

      {activeMonth && (
        <section className="space-y-4" data-testid="gst-month-detail">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Landmark className="size-5 text-primary" />
              <h2 className="font-heading text-2xl font-semibold" data-testid="gst-month-title">{label(activeMonth)}</h2>
              {det && (
                <span className="text-sm text-muted-foreground" data-testid="gst-month-counts">
                  {det.totals.invoices} tax invoices · {det.b2b_count} B2B · {det.b2c_count} B2C
                  {det.non_gst_bills > 0 && ` · ${det.non_gst_bills} bills without GST`}
                </span>
              )}
            </div>
            <Button onClick={() => apiDownload(`/reports/gst/export?month=${activeMonth}`, `gst-${activeMonth}.xlsx`).catch((e) => toast.error(errorMessage(e)))} data-testid="gst-export-button">
              <Download className="size-4" /> Download Excel
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {tiles.map((t) => (
              <div key={t.id} className={cn("rounded-xl border p-4", t.tone)} data-testid={`gst-tile-${t.id}`}>
                <p className="text-xs font-medium uppercase tracking-wider opacity-80">{t.label}</p>
                <p className="mt-2 font-mono text-xl tabular-nums md:text-2xl" data-testid={`gst-tile-${t.id}-value`}>{m(t.value)}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <p className="border-b border-border px-4 py-2.5 text-sm font-medium">Invoices</p>
              <Table data-testid="gst-invoices-table">
                <TableHeader>
                  <TableRow className="bg-muted/60 hover:bg-muted/60">
                    <TableHead>Invoice</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead className="text-right">Taxable</TableHead>
                    <TableHead className="text-right">CGST</TableHead>
                    <TableHead className="text-right">SGST</TableHead>
                    <TableHead className="text-right">IGST</TableHead>
                    <TableHead className="text-right">Value</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {det && det.invoices.length === 0 && (
                    <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground" data-testid="gst-invoices-empty">No tax invoices this month. Tick "GST tax invoice" when making a bill.</TableCell></TableRow>
                  )}
                  {det?.invoices.map((r) => (
                    <TableRow key={r.order_id} className="even:bg-muted/30" data-testid={`gst-invoice-${r.bill_no}`}>
                      <TableCell>
                        <Link to={`/orders/${r.order_id}`} className="font-mono text-sm text-sky-300 hover:underline">{r.bill_no}</Link>
                        <div className="font-mono text-xs text-muted-foreground">{r.date}</div>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{r.customer}</div>
                        <div className="text-xs text-muted-foreground">{r.type}{r.gstin ? ` · ${r.gstin}` : ""} · {r.supply}</div>
                      </TableCell>
                      <TableCell className={num}>{m(r.taxable)}</TableCell>
                      <TableCell className={num}>{m(r.cgst)}</TableCell>
                      <TableCell className={num}>{m(r.sgst)}</TableCell>
                      <TableCell className={num}>{m(r.igst)}</TableCell>
                      <TableCell className={num}>{m(r.invoice_value)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <p className="border-b border-border px-4 py-2.5 text-sm font-medium">HSN / SAC summary</p>
              <Table data-testid="gst-hsn-table">
                <TableHeader>
                  <TableRow className="bg-muted/60 hover:bg-muted/60">
                    <TableHead>HSN</TableHead>
                    <TableHead className="text-right">Rate</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Taxable</TableHead>
                    <TableHead className="text-right">GST</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {det && det.hsn.length === 0 && (
                    <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">Nothing to summarise yet.</TableCell></TableRow>
                  )}
                  {det?.hsn.map((h) => (
                    <TableRow key={`${h.hsn}-${h.gst_pct}-${h.unit}`} className="even:bg-muted/30" data-testid={`gst-hsn-${h.hsn}-${h.gst_pct}`}>
                      <TableCell>
                        <div className="font-mono text-sm">{h.hsn}</div>
                        <div className="max-w-[180px] truncate text-xs text-muted-foreground">{h.description}</div>
                      </TableCell>
                      <TableCell className={num}>{h.gst_pct}%</TableCell>
                      <TableCell className={num}>{qty(h.qty)} {h.unit}</TableCell>
                      <TableCell className={num}>{m(h.taxable)}</TableCell>
                      <TableCell className={num}>{m(h.tax)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        </section>
      )}
      {activeMonth && <PurchaseRegisterCard month={activeMonth} currency={settings.currency} />}
    </div>
  );
}

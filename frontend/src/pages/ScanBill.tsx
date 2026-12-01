import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Camera, FileImage, RotateCcw, Sparkles, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReviewItemsTable } from "@/components/ReviewItemsTable";
import { apiPost } from "@/lib/api";
import { assignCodes, draftFromBill } from "@/lib/drafts";
import { errorMessage, imageToJpegDataUrl } from "@/lib/format";
import { useProducts, useSettings } from "@/lib/queries";
import type { BillExtractResult, BillModel, DraftItem } from "@/lib/types";
import { cn } from "@/lib/utils";

const MODELS: { value: BillModel; label: string; hint: string }[] = [
  { value: "gemini", label: "Gemini 3 Flash", hint: "Fast · recommended" },
  { value: "openai", label: "GPT-5.2", hint: "OpenAI" },
  { value: "claude", label: "Claude Sonnet 4.5", hint: "Anthropic" },
];

export default function ScanBill() {
  const navigate = useNavigate();
  const { settings } = useSettings();
  const products = useProducts();
  const [model, setModel] = useState<BillModel>("gemini");
  const [preview, setPreview] = useState<string | null>(null);
  const [meta, setMeta] = useState<BillExtractResult | null>(null);
  const [rows, setRows] = useState<DraftItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const extract = useMutation({
    mutationFn: (dataUrl: string) => apiPost<BillExtractResult>("/bills/extract", { image_base64: dataUrl, model }),
    onSuccess: async (res) => {
      setMeta(res);
      if (!res.items.length) return void toast.warning("No product lines found on this image");
      try {
        const drafts = await assignCodes(res.items.map((i) => draftFromBill(i, settings)), products.data ?? []);
        setRows(drafts);
        toast.success(`Read ${res.items.length} items — check codes & MRPs, then save`);
      } catch (e) {
        toast.error(errorMessage(e));
      }
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const handle = async (src: Blob | string) => {
    try {
      const url = await imageToJpegDataUrl(src);
      setPreview(url);
      setRows([]);
      setMeta(null);
      extract.mutate(url);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) void handle(f);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Inward · bill OCR</p>
        <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Scan a purchase bill</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Take a photo or upload the bill. AI reads every line, assigns unique codes and works out the MRP with your
          formulas — review and adjust anything, then save to stock.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
        <div
          className={cn(
            "relative flex min-h-[340px] flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed bg-card p-4 transition-colors duration-150",
            dragging ? "border-primary bg-primary/5" : "border-border",
          )}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files[0];
            if (f) void handle(f);
          }}
          data-testid="bill-dropzone"
        >
          {preview ? (
            <div className="relative w-full">
              <img src={preview} alt="Bill preview" className="max-h-[460px] w-full rounded-md object-contain" data-testid="bill-preview-image" />
              {extract.isPending && (
                <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-md bg-sky-500/5" data-testid="bill-scanning-overlay">
                  <div className="scan-beam h-[10%] w-full bg-gradient-to-b from-transparent via-sky-400/50 to-transparent" />
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 text-center">
              <div className="grid size-14 place-items-center rounded-full bg-secondary">
                <FileImage className="size-6 text-sky-300" />
              </div>
              <p className="font-medium">Drop a bill photo here</p>
              <p className="text-xs text-muted-foreground">JPG, PNG or WEBP · phone photos are fine</p>
            </div>
          )}
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPick} data-testid="bill-file-input" />
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPick} data-testid="bill-camera-input" />
        </div>

        <div className="space-y-5">
          <div className="space-y-2">
            <p className="text-sm font-medium">AI model</p>
            <div className="grid grid-cols-3 gap-2" data-testid="model-picker">
              {MODELS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setModel(m.value)}
                  className={cn(
                    "rounded-lg border p-3 text-left transition-colors duration-150",
                    model === m.value ? "border-primary bg-primary/10" : "border-border bg-card hover:border-muted-foreground/40",
                  )}
                  data-testid={`model-option-${m.value}`}
                  data-selected={model === m.value || undefined}
                >
                  <div className="text-sm font-medium">{m.label}</div>
                  <div className="text-xs text-muted-foreground">{m.hint}</div>
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="lg" onClick={() => cameraRef.current?.click()} disabled={extract.isPending} data-testid="bill-camera-button">
              <Camera className="size-4" /> Take photo
            </Button>
            <Button size="lg" variant="secondary" onClick={() => fileRef.current?.click()} disabled={extract.isPending} data-testid="bill-upload-button">
              <Upload className="size-4" /> Upload image
            </Button>
            <Button size="lg" variant="outline" onClick={() => void handle("/sample-bill.jpg")} disabled={extract.isPending} data-testid="bill-sample-button">
              <Sparkles className="size-4" /> Try sample bill
            </Button>
            {preview && !extract.isPending && (
              <Button size="lg" variant="ghost" onClick={() => extract.mutate(preview)} data-testid="bill-reread-button">
                <RotateCcw className="size-4" /> Re-read with {MODELS.find((m) => m.value === model)?.label}
              </Button>
            )}
          </div>

          <div className="rounded-xl border border-border bg-card p-4" data-testid="bill-status-panel">
            {extract.isPending ? (
              <p className="text-sm text-sky-300" data-testid="bill-status-reading">Reading the bill… this usually takes 5–20 seconds.</p>
            ) : meta ? (
              <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                {[
                  ["Supplier", meta.supplier, "bill-meta-supplier"],
                  ["Bill no.", meta.bill_no, "bill-meta-number"],
                  ["Bill date", meta.bill_date, "bill-meta-date"],
                  ["Read by", meta.model_used, "bill-meta-model"],
                ].map(([k, v, id]) => (
                  <div key={id}>
                    <dt className="text-xs text-muted-foreground">{k}</dt>
                    <dd className="truncate font-medium" data-testid={id}>{v || "—"}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <ol className="space-y-1.5 text-sm text-muted-foreground">
                <li>1. Take or upload a clear photo of the bill.</li>
                <li>2. Check the unique codes, quantities and base costs it found.</li>
                <li>3. Keep the default MRP formula, set your own, or fix the MRP — per product.</li>
                <li>4. Save: new items are added, matching codes are restocked.</li>
              </ol>
            )}
          </div>
        </div>
      </div>

      {rows.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-heading text-xl font-semibold">Review items</h2>
          <ReviewItemsTable
            rows={rows}
            onRowsChange={setRows}
            settings={settings}
            products={products.data ?? []}
            onSaved={() => navigate("/")}
            bill={meta ? { supplier: meta.supplier, supplier_gstin: "", bill_no: meta.bill_no, bill_date: /^\d{4}-\d{2}-\d{2}$/.test(meta.bill_date) ? meta.bill_date : "", igst: false } : undefined}
          />
        </section>
      )}
    </div>
  );
}

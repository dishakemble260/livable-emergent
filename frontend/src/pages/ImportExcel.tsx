import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, FileSpreadsheet, ListChecks, Upload } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ReviewItemsTable } from "@/components/ReviewItemsTable";
import { apiPost } from "@/lib/api";
import { assignCodes, draftFromSheet, SHEET_FIELDS } from "@/lib/drafts";
import { errorMessage, fileToBase64 } from "@/lib/format";
import { useProducts, useSettings } from "@/lib/queries";
import type { DraftItem, ExcelParseResult } from "@/lib/types";

const NONE = "__none__";

export default function ImportExcel() {
  const navigate = useNavigate();
  const { settings } = useSettings();
  const products = useProducts();
  const [parsed, setParsed] = useState<ExcelParseResult | null>(null);
  const [mapping, setMapping] = useState<Record<string, string | null>>({});
  const [rows, setRows] = useState<DraftItem[]>([]);
  const [building, setBuilding] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const parse = useMutation({
    mutationFn: async (file: File) =>
      apiPost<ExcelParseResult>("/import/parse", { filename: file.name, file_base64: await fileToBase64(file) }),
    onSuccess: (r) => {
      setParsed(r);
      setMapping(r.mapping);
      setRows([]);
      toast.success(`Found ${r.rows.length} rows in ${r.filename}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const build = async () => {
    if (!parsed) return;
    if (!mapping.name) return void toast.error("Choose which column holds the product name");
    setBuilding(true);
    try {
      const drafts = parsed.rows
        .map((r) => draftFromSheet(r, mapping, settings))
        .filter((d): d is DraftItem => d !== null);
      if (!drafts.length) return void toast.error("No rows with a product name");
      setRows(await assignCodes(drafts, products.data ?? []));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBuilding(false);
    }
  };

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) parse.mutate(f);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Inward · spreadsheet</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Import a ready stock list</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Upload an .xlsx or .csv file, match its columns, then review codes and MRPs before saving.
          </p>
        </div>
        <a href="/stock-template.csv" download className={buttonVariants({ variant: "outline" })} data-testid="import-template-link">
          <Download className="size-4" /> Sample template
        </a>
        <a href="/raw-materials-template.csv" download className={buttonVariants({ variant: "ghost" })} data-testid="import-raw-template-link">
          <Download className="size-4" /> Raw materials template
        </a>
      </div>

      <div className="flex flex-wrap items-center gap-4 rounded-xl border-2 border-dashed border-border bg-card p-6">
        <div className="grid size-12 place-items-center rounded-full bg-secondary">
          <FileSpreadsheet className="size-5 text-emerald-400" />
        </div>
        <div className="flex-1">
          <p className="font-medium" data-testid="import-file-name">{parsed ? parsed.filename : "Choose your stock list"}</p>
          <p className="text-xs text-muted-foreground">
            {parsed ? `${parsed.rows.length} rows · ${parsed.columns.length} columns` : "Columns like Name, Code, Qty, Cost, GST, MRP are detected automatically"}
          </p>
        </div>
        <input ref={fileRef} type="file" accept=".xlsx,.xlsm,.csv" className="hidden" onChange={onPick} data-testid="import-file-input" />
        <Button size="lg" onClick={() => fileRef.current?.click()} disabled={parse.isPending} data-testid="import-upload-button">
          <Upload className="size-4" /> {parse.isPending ? "Reading…" : parsed ? "Choose another file" : "Upload file"}
        </Button>
      </div>

      {parsed && (
        <section className="space-y-4">
          <h2 className="font-heading text-xl font-semibold">Match columns</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            {SHEET_FIELDS.map((f) => (
              <div key={f.key} className="space-y-1.5">
                <Label className="text-xs">{f.label}</Label>
                <Select
                  value={mapping[f.key] ?? NONE}
                  onValueChange={(v: string) => setMapping((m) => ({ ...m, [f.key]: v === NONE ? null : v }))}
                >
                  <SelectTrigger className="w-full" data-testid={`map-${f.key}-select`}>
                    <SelectValue>{(v) => (v === NONE ? "— not in file —" : String(v))}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>— not in file —</SelectItem>
                    {parsed.columns.map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>

          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <Table data-testid="import-preview-table">
              <TableHeader>
                <TableRow className="bg-muted/60 hover:bg-muted/60">
                  {parsed.columns.map((c) => (
                    <TableHead key={c}>{c}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {parsed.rows.slice(0, 5).map((r, i) => (
                  <TableRow key={i}>
                    {parsed.columns.map((c) => (
                      <TableCell key={c} className="font-mono text-xs">{r[c] === null || r[c] === undefined ? "" : String(r[c])}</TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Button onClick={() => void build()} disabled={building} data-testid="import-build-button">
            <ListChecks className="size-4" /> {building ? "Preparing…" : `Review ${parsed.rows.length} rows`}
          </Button>
        </section>
      )}

      {rows.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-heading text-xl font-semibold">Review items</h2>
          <ReviewItemsTable rows={rows} onRowsChange={setRows} settings={settings} products={products.data ?? []} onSaved={() => navigate("/")} />
        </section>
      )}
    </div>
  );
}

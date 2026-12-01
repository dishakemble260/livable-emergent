import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { invalidateStock } from "@/lib/queries";
import { queryClient } from "@/lib/queryClient";
import type { BulkActionResult, StockRow } from "@/lib/types";

/** LDS001 → LDS002, LDS003 … keeping the number width. */
export function fillCodes(start: string, count: number): string[] {
  const m = /^(.*?)(\d+)([^\d]*)$/.exec(start.trim());
  if (!m) return Array.from({ length: count }, (_, i) => (i === 0 ? start.trim() : `${start.trim()}${i + 1}`));
  const [, head, digits, tail] = m;
  return Array.from({ length: count }, (_, i) => `${head}${String(Number(digits) + i).padStart(digits.length, "0")}${tail}`);
}

/** Spreadsheet-style fill: type the first code, the rest auto-increment; every code stays editable. */
export function BulkCodesDialog({ rows, onClose, onDone }: { rows: StockRow[]; onClose: () => void; onDone: () => void }) {
  const [start, setStart] = useState(rows[0]?.code ?? "LDS001");
  const [codes, setCodes] = useState<string[]>(() => fillCodes(rows[0]?.code ?? "LDS001", rows.length));
  const save = useMutation({
    mutationFn: () => apiPost<BulkActionResult>("/products/bulk-codes", { items: rows.map((r, i) => ({ id: r.id, code: codes[i] })) }),
    onSuccess: async (r) => {
      toast.success(`${r.changed} codes updated`);
      await invalidateStock();
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg" data-testid="bulk-codes-dialog">
        <DialogHeader>
          <DialogTitle>Fill item codes · {rows.length} items</DialogTitle>
          <DialogDescription>Type the first code (e.g. LDS003) and press Fill — the rest count up. Edit any code before saving.</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input value={start} onChange={(e) => setStart(e.target.value)} className="font-mono" data-testid="bulk-codes-start" />
          <Button type="button" variant="secondary" onClick={() => setCodes(fillCodes(start, rows.length))} data-testid="bulk-codes-fill">Fill</Button>
        </div>
        <div className="space-y-1.5">
          {rows.map((r, i) => (
            <div key={r.id} className="flex items-center gap-2 text-sm">
              <span className="w-20 shrink-0 font-mono text-xs text-muted-foreground">{r.code}</span>
              <span className="min-w-0 flex-1 truncate">{r.name}</span>
              <Input value={codes[i] ?? ""} onChange={(e) => setCodes((c) => c.map((x, j) => (j === i ? e.target.value : x)))} className="h-8 w-32 font-mono" data-testid={`bulk-code-${i}`} />
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending || codes.some((c) => !c.trim())} data-testid="bulk-codes-save">Save codes</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function LocationDialog({ ids, endpoint, locations, onClose, onDone }: { ids: string[]; endpoint: string; locations: string[]; onClose: () => void; onDone: () => void }) {
  const [value, setValue] = useState(locations[0] ?? "");
  const save = useMutation({
    mutationFn: () => apiPost<BulkActionResult>(endpoint, { ids, action: "set_location", value }),
    onSuccess: async (r) => {
      toast.success(`${r.changed} moved to ${value}`);
      await Promise.all([invalidateStock(), queryClient.invalidateQueries({ queryKey: ["assets"] })]);
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-testid="location-dialog">
        <DialogHeader>
          <DialogTitle>Move {ids.length} to a location</DialogTitle>
          <DialogDescription>Only the location changes — quantities stay the same. Each move is kept in History.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          {locations.map((l) => (
            <Button key={l} type="button" size="sm" variant={value === l ? "default" : "secondary"} onClick={() => setValue(l)} data-testid={`location-pick-${l}`}>{l}</Button>
          ))}
        </div>
        <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="or type another location" data-testid="location-input" />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending || !value.trim()} data-testid="location-save">Move</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { NumInput } from "@/components/NumInput";
import { apiDelete, apiPost } from "@/lib/api";
import { DIVISION_LABELS, DIVISIONS } from "@/lib/divisions";
import { errorMessage, money } from "@/lib/format";
import { invalidateStock, useExpenses, useSettings, useToday } from "@/lib/queries";
import type { Expense, ExpenseCreate, ExpenseDivision, OkResult , ExpenseKind } from "@/lib/types";

const KIND_LABEL: Record<ExpenseKind, string> = { expense: "Running expense", restock: "Reinvest in stock", withdrawal: "Personal withdrawal", investment: "Investment elsewhere" };

const CATEGORIES = ["Rent", "Salaries", "Tailor wages", "Electricity", "Transport", "Packaging", "Machine maintenance", "Marketing", "Misc"];
const divLabel = (d: ExpenseDivision) => (d === "general" ? "Whole business" : DIVISION_LABELS[d]);
const num = "text-right font-mono tabular-nums";

export default function Expenses() {
  const { settings } = useSettings();
  const expenses = useExpenses();
  const today = useToday().data?.date ?? "";
  const [month, setMonth] = useState("");
  const [deleting, setDeleting] = useState<Expense | null>(null);
  const [f, setF] = useState<ExpenseCreate>({ category: "Rent", division: "general", amount: 0, note: "", date: "" });
  const set = (p: Partial<ExpenseCreate>) => setF((x) => ({ ...x, ...p }));
  const m = (n: number) => money(n, settings.currency);

  const rows = useMemo(
    () => (expenses.data && !expenses.isError ? expenses.data : []).filter((e) => !month || e.date.startsWith(month)),
    [expenses.data, expenses.isError, month],
  );
  const byCat = useMemo(() => {
    const map = new Map<string, number>();
    rows.forEach((e) => map.set(e.category, (map.get(e.category) ?? 0) + e.amount));
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);
  const total = rows.reduce((a, e) => a + e.amount, 0);

  const save = useMutation({
    mutationFn: () => apiPost<Expense>("/expenses", { ...f, date: f.date || today || null }),
    onSuccess: async (e) => {
      toast.success(`Expense added: ${e.category} ${m(e.amount)}`);
      set({ amount: 0, note: "" });
      await invalidateStock();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const del = useMutation({
    mutationFn: (id: string) => apiDelete<OkResult>(`/expenses/${id}`),
    onSuccess: async () => {
      toast.success("Expense deleted");
      setDeleting(null);
      await invalidateStock();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Costs · shop expenses</p>
        <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">Expenses</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Rent, salaries, electricity and more — subtracted in the profit &amp; loss statement to show net profit.</p>
      </div>
      <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!f.category.trim()) return void toast.error("Enter a category");
              if (f.amount <= 0) return void toast.error("Amount must be more than 0");
              save.mutate();
            }}
            className="space-y-4 rounded-xl border border-border bg-card p-5"
            data-testid="expense-form"
          >
            <div className="flex items-center gap-2">
              <Wallet className="size-4 text-amber-300" />
              <h2 className="font-heading text-lg font-semibold">Add expense</h2>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="ex-cat">Category</Label>
                <Input id="ex-cat" value={f.category} onChange={(e) => set({ category: e.target.value })} list="expense-cats" data-testid="expense-category-input" />
                <datalist id="expense-cats">{CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ex-amt">Amount</Label>
                <NumInput id="ex-amt" value={f.amount} onChange={(v) => set({ amount: v ?? 0 })} data-testid="expense-amount-input" />
              </div>
              <div className="space-y-1.5">
                <Label>Charged to</Label>
                <Select value={f.division} onValueChange={(v: string) => set({ division: v as ExpenseDivision })}>
                  <SelectTrigger className="w-full" data-testid="expense-division-select">
                    <SelectValue>{(v) => divLabel(v as ExpenseDivision)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {(["general", ...DIVISIONS] as ExpenseDivision[]).map((d) => <SelectItem key={d} value={d} data-testid={`expense-division-${d}`}>{divLabel(d)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Money type</Label>
                <Select value={f.kind ?? "expense"} onValueChange={(v: string) => set({ kind: v as ExpenseKind })}>
                  <SelectTrigger className="w-full" data-testid="expense-kind-select"><SelectValue>{(v) => KIND_LABEL[v as ExpenseKind]}</SelectValue></SelectTrigger>
                  <SelectContent>{(Object.keys(KIND_LABEL) as ExpenseKind[]).map((k) => <SelectItem key={k} value={k} data-testid={`expense-kind-${k}`}>{KIND_LABEL[k]}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ex-date">Date</Label>
                <Input id="ex-date" type="date" value={f.date || today} onChange={(e) => set({ date: e.target.value })} data-testid="expense-date-input" />
              </div>
              <div className="col-span-2 space-y-1.5">
                <Label htmlFor="ex-note">Note</Label>
                <Input id="ex-note" value={f.note} onChange={(e) => set({ note: e.target.value })} data-testid="expense-note-input" />
              </div>
            </div>
            <Button type="submit" className="w-full" disabled={save.isPending} data-testid="expense-submit-button">{save.isPending ? "Saving…" : "Add expense"}</Button>
          </form>
          <div className="rounded-xl border border-border bg-card p-5" data-testid="expense-category-summary">
            <h3 className="mb-3 text-sm font-medium">By category {month && <span className="text-muted-foreground">· {month}</span>}</h3>
            {byCat.length === 0 && <p className="text-sm text-muted-foreground">No expenses.</p>}
            <div className="space-y-2">
              {byCat.map(([c, v]) => (
                <div key={c} className="space-y-1">
                  <div className="flex justify-between text-sm"><span>{c}</span><span className="font-mono">{m(v)}</span></div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-amber-500/70" style={{ width: `${total ? (v / total) * 100 : 0}%` }} /></div>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="space-y-3">
          <label className="block w-fit space-y-1 text-xs text-muted-foreground">
            Filter month
            <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-[180px]" data-testid="expense-month-input" />
          </label>
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <Table data-testid="expenses-table">
              <TableHeader>
                <TableRow className="bg-muted/60 hover:bg-muted/60">
                  <TableHead>Date</TableHead><TableHead>Category</TableHead><TableHead>Charged to</TableHead><TableHead>Note</TableHead><TableHead className="text-right">Amount</TableHead><TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 && (
                  <TableRow><TableCell colSpan={6} className="py-12 text-center text-muted-foreground" data-testid="expenses-empty">{expenses.isLoading ? "Loading…" : "No expenses recorded."}</TableCell></TableRow>
                )}
                {rows.map((e) => (
                  <TableRow key={e.id} className="even:bg-muted/30" data-testid={`expense-row-${e.id}`}>
                    <TableCell className="font-mono text-xs">{e.date}</TableCell>
                    <TableCell className="font-medium">{e.category}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{divLabel(e.division)}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{e.note}</TableCell>
                    <TableCell className={num}>{m(e.amount)}</TableCell>
                    <TableCell><Button size="icon-sm" variant="ghost" onClick={() => setDeleting(e)} data-testid={`expense-delete-${e.id}`}><Trash2 className="size-4 text-red-400" /></Button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
              {rows.length > 0 && (
                <TableFooter>
                  <TableRow className="bg-muted/60 font-medium"><TableCell colSpan={4}>{rows.length} expenses</TableCell><TableCell className={num} data-testid="expenses-total">{m(total)}</TableCell><TableCell /></TableRow>
                </TableFooter>
              )}
            </Table>
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this expense?"
        description={deleting ? `${deleting.category} · ${m(deleting.amount)} on ${deleting.date}` : ""}
        pending={del.isPending}
        onConfirm={() => deleting && del.mutate(deleting.id)}
      />
    </div>
  );
}

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Brain, CalendarClock, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { apiGet, apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { keys, useInsightHistory, useSettings } from "@/lib/queries";
import { queryClient } from "@/lib/queryClient";
import type { InsightModel, InsightRun, MonthlyTrigger } from "@/lib/types";
import { cn } from "@/lib/utils";

const MODELS: { id: InsightModel; label: string; hint: string }[] = [
  { id: "opus", label: "Claude Opus 5.5", hint: "Deep reasoning · slower" },
  { id: "sonnet", label: "Claude Sonnet 5.5", hint: "Balanced everyday analyst" },
  { id: "luna", label: "GPT-6 Luna", hint: "Fast and concise" },
];

const PRESETS = [
  { label: "Full business review", q: "" },
  { label: "What should I reorder?", q: "Which products in each division should I reorder now, how much, and which slow movers should I stop buying? Use closing stock and sales." },
  { label: "Are discounts too high?", q: "Analyse discounts given on goods and services by product and division. Where are discounts eating profit, and what discount limits should I set?" },
  { label: "Manufacturing cost check", q: "Check manufacturing: raw material usage, cost per unit of finished products versus MRP and margin. How can I lower cost or price better?" },
  { label: "Cut expenses", q: "Review expenses against income by month. Which expenses are too high relative to sales, and what is the break-even monthly sales figure?" },
];

export default function Insights() {
  const [models, setModels] = useState<InsightModel[]>(["opus", "sonnet", "luna"]);
  const [question, setQuestion] = useState("");
  const [runId, setRunId] = useState<string | null>(null);
  const history = useInsightHistory();

  const run = useQuery({
    queryKey: [...keys.insights, runId],
    queryFn: () => apiGet<InsightRun>(`/insights/${runId}`),
    enabled: runId !== null,
    refetchInterval: (q) => (q.state.data?.status === "running" ? 2500 : false),
  });

  const start = useMutation({
    mutationFn: () => apiPost<InsightRun>("/insights", { models, question }),
    onSuccess: (r) => {
      queryClient.setQueryData([...keys.insights, r.id], r);
      setRunId(r.id);
      void queryClient.invalidateQueries({ queryKey: keys.insights, exact: true });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const current = run.data;
  const running = current?.status === "running";
  const doneId = current?.status === "done" ? current.id : null;
  useEffect(() => {
    if (doneId) void queryClient.invalidateQueries({ queryKey: keys.insights, exact: true });
  }, [doneId]);

  const toggle = (id: InsightModel, on: boolean) => setModels((ms) => (on ? [...new Set([...ms, id])] : ms.filter((m) => m !== id)));
  const { settings } = useSettings();
  const monthly = useMutation({
    mutationFn: () => apiPost<MonthlyTrigger>("/insights/monthly/run-now", {}),
    onSuccess: (t) => {
      if (!t.started) return void toast.info(t.message);
      setRunId(t.run_id);
      toast.success(`Monthly review for ${t.period} started${settings.report_email ? ` — it will be emailed to ${settings.report_email}` : ""}`);
      void queryClient.invalidateQueries({ queryKey: keys.insights, exact: true });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">AI analyst · every division</p>
        <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight md:text-4xl">AI business insights</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Your stock, sales, services, production, expenses and P&amp;L go to the selected AI models. Compare their advice side by side.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-sky-500/25 bg-[#082333]/60 p-4" data-testid="monthly-review-card">
        <div className="flex items-start gap-3">
          <CalendarClock className="mt-0.5 size-5 text-sky-300" />
          <div>
            <p className="font-medium">Monthly AI review — 1st of every month, 9:00 AM</p>
            <p className="text-sm text-muted-foreground" data-testid="monthly-review-status">
              {settings.monthly_report_enabled
                ? `Opus 5.5, Sonnet 5.5 and GPT-6 Luna review last month vs the month before${settings.report_email ? ` · emailed to ${settings.report_email}` : " · saved here (no email set in Settings)"}`
                : "Turned off in Settings"}
            </p>
          </div>
        </div>
        <Button variant="secondary" disabled={monthly.isPending || running} onClick={() => monthly.mutate()} data-testid="monthly-run-now-button">
          {monthly.isPending ? "Starting…" : "Run last month's review now"}
        </Button>
      </div>

      <div className="grid gap-5 rounded-xl border border-border bg-card p-5 lg:grid-cols-[1fr_320px]">
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2" data-testid="insight-presets">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setQuestion(p.q)}
                className={cn("rounded-full border px-3 py-1 text-xs transition-colors duration-150", question === p.q ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}
                data-testid={`insight-preset-${p.label.toLowerCase().replace(/[^a-z]+/g, "-")}`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <Textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Leave empty for a full business review, or ask anything — e.g. Why did profit drop this month?"
            rows={4}
            data-testid="insight-question-input"
          />
        </div>
        <div className="space-y-3">
          <p className="text-sm font-medium">Models</p>
          {MODELS.map((m) => (
            <label key={m.id} className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 transition-colors duration-150 hover:bg-muted/40">
              <Checkbox checked={models.includes(m.id)} onCheckedChange={(c) => toggle(m.id, c === true)} data-testid={`insight-model-${m.id}`} />
              <span>
                <span className="block text-sm font-medium">{m.label}</span>
                <span className="block text-xs text-muted-foreground">{m.hint}</span>
              </span>
            </label>
          ))}
          <Button className="w-full" size="lg" disabled={!models.length || start.isPending || running} onClick={() => start.mutate()} data-testid="insight-run-button">
            {start.isPending || running ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            {running ? "Analysing…" : "Analyse my business"}
          </Button>
        </div>
      </div>

      {current && (
        <section className="space-y-3" data-testid="insight-results">
          <p className="text-sm text-muted-foreground">
            {current.kind === "monthly" && (
              <span className="mr-2 rounded border border-sky-500/40 px-1.5 py-0.5 text-xs text-sky-300" data-testid="insight-monthly-badge">
                Monthly · {current.period}
                {current.email_status ? ` · email ${current.email_status}` : current.status === "running" ? " · email after all 3 finish" : ""}
              </span>
            )}
            <span className="font-medium text-foreground">Question:</span> {current.question}
          </p>
          <div className={cn("grid gap-4", current.answers.length === 2 && "lg:grid-cols-2", current.answers.length === 3 && "lg:grid-cols-3")}>
              {current.answers.map((a) => (
                <article key={a.model} className="flex flex-col rounded-xl border border-border bg-card" data-testid={`insight-answer-${a.model}`}>
                  <header className="flex items-center justify-between border-b border-border px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Brain className="size-4 text-sky-300" />
                      <span className="font-heading font-semibold">{MODELS.find((m) => m.id === a.model)?.label}</span>
                    </div>
                    <span className="font-mono text-[11px] text-muted-foreground" data-testid={`insight-status-${a.model}`}>
                      {a.status === "pending" ? "thinking…" : a.status === "error" ? "failed" : `${a.seconds}s`}
                    </span>
                  </header>
                  <div className="max-h-[560px] flex-1 overflow-y-auto px-4 py-3 text-sm leading-relaxed">
                    {a.status === "pending" && (
                      <div className="space-y-2" data-testid={`insight-loading-${a.model}`}>
                        {[90, 75, 85, 60, 80].map((w, i) => <div key={i} className="h-3 animate-pulse rounded bg-muted" style={{ width: `${w}%` }} />)}
                      </div>
                    )}
                    {a.status === "error" && <p className="text-red-400" data-testid={`insight-error-${a.model}`}>{a.error || "This model could not answer. Try again."}</p>}
                    {a.status === "done" && <div className="whitespace-pre-wrap" data-testid={`insight-text-${a.model}`}>{a.text.replace(/\*\*|__/g, "").replace(/^#{1,6}\s*/gm, "")}</div>}
                  </div>
                </article>
              ))}
          </div>
        </section>
      )}

      {history.data && history.data.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-heading text-lg font-semibold">Past analyses</h2>
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card" data-testid="insight-history">
            {history.data.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => {
                  queryClient.setQueryData([...keys.insights, h.id], h);
                  setRunId(h.id);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className={cn("flex w-full items-center justify-between gap-4 px-4 py-3 text-left text-sm transition-colors duration-150 hover:bg-muted/40", runId === h.id && "bg-muted/40")}
                data-testid={`insight-history-${h.id}`}
              >
                <span className="line-clamp-1">{h.kind === "monthly" ? `Monthly review · ${h.period}${h.email_status ? ` · email ${h.email_status}` : ""}` : h.question}</span>
                <span className="shrink-0 font-mono text-xs text-muted-foreground">
                  {new Date(h.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · {h.answers.map((a) => ({ opus: "Opus", sonnet: "Sonnet", luna: "Luna" })[a.model]).join(", ")}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

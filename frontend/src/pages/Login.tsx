import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Delete, Lock } from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { beginSession } from "@/lib/session";
import type { Me } from "@/lib/types";
import { cn } from "@/lib/utils";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "back"];

export default function Login() {
  const navigate = useNavigate();
  const [pin, setPin] = useState("");
  const [shake, setShake] = useState(0);

  const login = useMutation({
    mutationFn: (p: string) => apiPost<Me>("/auth/login", { pin: p }),
    onSuccess: () => {
      beginSession();
      navigate("/", { replace: true });
    },
    onError: (e) => {
      setShake((n) => n + 1);
      setPin("");
      toast.error(errorMessage(e));
    },
  });

  const press = (k: string) => {
    if (k === "clear") return setPin("");
    if (k === "back") return setPin((p) => p.slice(0, -1));
    setPin((p) => (p.length < 8 ? p + k : p));
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pin) login.mutate(pin);
  };

  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-[1.2fr_1fr]">
      <Toaster richColors />
      <section className="grid-bg relative hidden flex-col justify-between overflow-hidden border-r border-border p-12 lg:flex">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-md bg-primary font-heading text-sm font-bold text-primary-foreground">B2</span>
          <span className="font-heading text-xl font-semibold tracking-tight">Bill2Stock</span>
        </div>
        <div className="max-w-lg space-y-5">
          <h1 className="font-heading text-5xl font-semibold leading-[1.05] tracking-tight">
            Snap the bill.
            <br />
            <span className="text-sky-300">Stock, MRP &amp; profit</span> follow.
          </h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Photograph a purchase bill or drop in your Excel stock list. Codes and MRPs are worked out with your
            formulas — then track what's sold, closing stock, investment, profit and every discount given.
          </p>
        </div>
        <div className="grid max-w-lg grid-cols-3 gap-3 font-mono text-xs">
          {[
            ["MRP", "cost × 1.18 × 1.40"],
            ["Closing", "stock in − sold"],
            ["Profit", "sold − cost of sold"],
          ].map(([a, b]) => (
            <div key={a} className="rounded-lg border border-border bg-card/70 p-3">
              <div className="text-muted-foreground">{a}</div>
              <div className="mt-1 text-foreground">{b}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-xs space-y-6" data-testid="pin-form">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Lock className="size-4" /> Locked
            </div>
            <h2 className="font-heading text-3xl font-semibold tracking-tight">Enter your PIN</h2>
          </div>
          <div key={shake} className={cn(shake > 0 && "pin-shake")}>
            <Input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))}
              placeholder="••••"
              className="h-14 text-center font-mono text-2xl tracking-[0.5em]"
              data-testid="pin-input"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            {KEYS.map((k) => (
              <Button
                key={k}
                type="button"
                variant={k === "clear" || k === "back" ? "ghost" : "secondary"}
                className="h-14 font-mono text-xl transition-transform duration-100 active:scale-95"
                onClick={() => press(k)}
                data-testid={`pin-key-${k}`}
              >
                {k === "back" ? <Delete className="size-5" /> : k === "clear" ? <span className="font-sans text-sm">Clear</span> : k}
              </Button>
            ))}
          </div>
          <Button type="submit" className="h-12 w-full text-base" disabled={!pin || login.isPending} data-testid="pin-submit-button">
            {login.isPending ? "Unlocking…" : "Unlock"}
          </Button>
          <p className="text-center text-xs text-muted-foreground" data-testid="pin-hint">
            Default PIN is 1234 — change it in Settings.
          </p>
        </form>
      </section>
    </div>
  );
}

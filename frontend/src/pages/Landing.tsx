import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { BarChart3, Building2, Check, FileText, Landmark, Mail, Phone, ScanLine, ShieldCheck, Users } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { inr } from "@/lib/razorpay";
import { usePublicConfig } from "@/lib/queries";
import { cn } from "@/lib/utils";

const FEATURES = [
  { icon: ScanLine, title: "Snap a bill, stock updates", text: "Photograph a supplier bill — items, codes and MRPs are filled for you with your own pricing formulas." },
  { icon: FileText, title: "GST bills & invoices", text: "Tax invoices with HSN, CGST/SGST or IGST, customer balances and WhatsApp reminders." },
  { icon: Landmark, title: "GST summary for filing", text: "Monthly CGST, SGST and IGST with an Excel download ready for your accountant." },
  { icon: BarChart3, title: "Profit you can trust", text: "Investment, sold stock, closing stock, discounts and a full P&L with expenses." },
  { icon: Building2, title: "Many companies, one login", text: "Run every business you own separately and switch between them in a tap." },
  { icon: Users, title: "Your team, your rules", text: "Staff make bills and sales without ever seeing your cost prices or profit." },
];

const FAQ = [
  ["How does the free trial work?", "Sign up and your trial starts straight away with every feature. No card needed. When it ends your data stays safe until you pick a plan."],
  ["Is GST included in the prices?", "No — 18% GST is added at checkout and shown separately on your tax invoice."],
  ["Can I manage more than one business?", "Yes. Create as many companies as you need; each keeps its own stock, bills, customers and reports."],
  ["What happens to my data if I stop paying?", "Nothing is deleted. You just can't open the companies until you renew."],
  ["How do I pay?", "UPI, cards and netbanking through Razorpay. Your plan activates the moment the payment is confirmed."],
];

export default function Landing() {
  const cfg = usePublicConfig().data;
  const trialDays = cfg?.trial_days ?? 2;
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-3">
          <span className="grid size-8 place-items-center rounded-md bg-primary font-heading text-sm font-bold text-primary-foreground">B2</span>
          <span className="font-heading text-lg font-semibold">Bill2Stock</span>
          <nav className="ml-auto flex items-center gap-1 text-sm">
            <a href="#features" className="hidden rounded-md px-3 py-1.5 text-muted-foreground hover:text-foreground md:inline">Features</a>
            <a href="#pricing" className="hidden rounded-md px-3 py-1.5 text-muted-foreground hover:text-foreground md:inline">Pricing</a>
            <a href="#faq" className="hidden rounded-md px-3 py-1.5 text-muted-foreground hover:text-foreground md:inline">FAQ</a>
            <Link to="/sign-in" className={buttonVariants({ variant: "ghost", size: "sm" })} data-testid="landing-login">Log in</Link>
            <Link to="/sign-up" className={buttonVariants({ size: "sm" })} data-testid="landing-signup">Start free trial</Link>
          </nav>
        </div>
      </header>

      <section className="grid-bg border-b border-border">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 md:grid-cols-[1.3fr_1fr] md:py-28">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
            <p className="font-mono text-xs uppercase tracking-widest text-sky-300">Billing · Inventory · GST · for Indian businesses</p>
            <h1 className="font-heading text-5xl font-semibold leading-[1.05] tracking-tight md:text-6xl" data-testid="landing-title">
              Snap the bill.<br /><span className="text-sky-300">Stock, MRP &amp; profit</span> follow.
            </h1>
            <p className="max-w-xl text-lg text-muted-foreground">
              Bill2Stock runs your stock, GST invoices, customer balances and profit — for every company you own — from one login.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link to="/sign-up" className={buttonVariants({ size: "lg" })} data-testid="landing-hero-trial">Start {trialDays}-day free trial</Link>
              <Link to="/sign-up?demo=1" className={buttonVariants({ size: "lg", variant: "secondary" })} data-testid="landing-hero-demo">Explore the live demo</Link>
            </div>
            <p className="text-xs text-muted-foreground">No card needed for the trial · Your data is never deleted</p>
          </motion.div>
          <div className="relative hidden md:block">
            <div className="absolute -inset-6 rounded-3xl bg-primary/20 blur-3xl" />
            <div className="relative space-y-3 rounded-2xl border border-border bg-card/90 p-5 shadow-2xl">
              {[["Closing stock value", "₹4,82,300"], ["Profit this month", "₹1,26,450"], ["GST collected (CGST+SGST)", "₹38,214"], ["Customer dues", "₹22,900"]].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between rounded-lg border border-border bg-background/60 px-4 py-3">
                  <span className="text-sm text-muted-foreground">{k}</span>
                  <span className="font-mono text-lg">{v}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-6xl px-5 py-20">
        <h2 className="font-heading text-3xl font-semibold">Everything a growing shop needs</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-xl border border-border bg-card p-5 transition-colors duration-150 hover:border-primary/50">
              <f.icon className="size-5 text-primary" />
              <h3 className="mt-3 font-heading text-lg font-semibold">{f.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="pricing" className="border-y border-border bg-card/40">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="font-heading text-3xl font-semibold">Simple pricing</h2>
          <p className="mt-2 text-muted-foreground">Every plan includes all features and unlimited companies. {cfg?.gst_pct ?? 18}% GST is added at checkout.</p>
          <div className="mt-8 grid gap-4 md:grid-cols-3" data-testid="landing-plans">
            {(cfg?.plans ?? []).map((p, i) => (
              <div key={p.id} className={cn("flex flex-col rounded-xl border bg-card p-6", i === 2 ? "border-primary" : "border-border")} data-testid={`landing-plan-${p.id}`}>
                <p className="font-heading text-lg font-semibold">{p.name}</p>
                <p className="mt-3 font-mono text-4xl">{inr(p.price)}</p>
                <p className="text-sm text-muted-foreground">+ GST {inr(Math.round(p.price * (cfg?.gst_pct ?? 18)) / 100)} · {p.days} days</p>
                <ul className="mt-5 flex-1 space-y-2 text-sm">
                  {["All features", "Unlimited companies", "Staff accounts", "GST tax invoices"].map((x) => (
                    <li key={x} className="flex items-center gap-2"><Check className="size-4 text-emerald-400" /> {x}</li>
                  ))}
                </ul>
                <Link to="/sign-up" className={cn(buttonVariants({ variant: i === 2 ? "default" : "secondary" }), "mt-6")}>Start with a free trial</Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="faq" className="mx-auto max-w-3xl px-5 py-20">
        <h2 className="font-heading text-3xl font-semibold">Questions</h2>
        <div className="mt-6 divide-y divide-border rounded-xl border border-border bg-card">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group p-5" data-testid="landing-faq-item">
              <summary className="cursor-pointer list-none font-medium">{q}</summary>
              <p className="mt-2 text-sm text-muted-foreground">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-6 px-5 py-8 text-sm text-muted-foreground" data-testid="landing-contact">
          <ShieldCheck className="size-4 text-primary" /> Support:
          {cfg?.support_email && <a href={`mailto:${cfg.support_email}`} className="flex items-center gap-1.5 hover:text-foreground"><Mail className="size-4" /> {cfg.support_email}</a>}
          {cfg?.support_phone && <a href={`tel:${cfg.support_phone}`} className="flex items-center gap-1.5 hover:text-foreground"><Phone className="size-4" /> {cfg.support_phone}</a>}
          <span className="ml-auto">© Bill2Stock</span>
        </div>
      </footer>
    </div>
  );
}

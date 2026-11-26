// Razorpay Checkout: the browser only collects the payment. The plan is activated by the
// backend after it verifies the signature AND fetches the payment from Razorpay (/api/billing/verify).
import { apiPost } from "./api";
import type { BillingOut, CheckoutOut } from "./types";

interface RzpResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}
interface RzpInstance {
  open: () => void;
  on: (event: string, cb: (r: { error?: { description?: string } }) => void) => void;
}
declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => RzpInstance;
  }
}

function loadScript(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Couldn't load the payment window — check your connection"));
    document.body.appendChild(s);
  });
}

/** Resolves with the updated billing after a verified payment; rejects on failure / close. */
export async function payForPlan(planId: string): Promise<BillingOut> {
  await loadScript();
  const co = await apiPost<CheckoutOut>("/billing/checkout", { plan_id: planId });
  return new Promise((resolve, reject) => {
    const rzp = new window.Razorpay!({
      key: co.key_id,
      order_id: co.order_id,
      amount: co.amount_paise,
      currency: co.currency,
      name: co.name,
      description: co.description,
      prefill: { email: co.prefill_email },
      theme: { color: "#2563eb" },
      handler: (r: RzpResponse) => {
        apiPost<BillingOut>("/billing/verify", { payment_id: co.payment_id, ...r }).then(resolve, reject);
      },
      modal: {
        ondismiss: () => {
          void apiPost(`/billing/payments/${co.payment_id}/cancel`).catch(() => undefined);
          reject(new Error("Payment window closed — nothing was charged"));
        },
      },
    });
    rzp.on("payment.failed", (r) => {
      void apiPost(`/billing/payments/${co.payment_id}/failed`, { reason: r.error?.description ?? "" }).catch(() => undefined);
    });
    rzp.open();
  });
}

export function timeLeft(expires: string | null): string {
  if (!expires) return "";
  const ms = new Date(expires).getTime() - Date.now();
  if (ms <= 0) return "ended";
  const h = Math.floor(ms / 3_600_000);
  return h >= 48 ? `${Math.floor(h / 24)} days left` : h >= 1 ? `${h} h left` : `${Math.max(1, Math.floor(ms / 60_000))} min left`;
}

export const inr = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

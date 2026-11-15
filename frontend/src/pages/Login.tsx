import { Navigate } from "react-router-dom";
import { SignIn, SignUp, useAuth } from "@clerk/react";

/** Sign-in / sign-up page: brand panel (desktop only) + Clerk's own form. */
export default function Login({ mode }: { mode: "sign-in" | "sign-up" }) {
  const { isLoaded, isSignedIn } = useAuth();
  if (isLoaded && isSignedIn) return <Navigate to="/" replace />;

  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-[1.2fr_1fr]">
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
        <p className="max-w-lg text-sm text-muted-foreground">
          New staff accounts wait for the owner's approval before they can see any shop data.
        </p>
      </section>

      <section className="flex flex-col items-center justify-center gap-6 p-4 py-10" data-testid={`auth-${mode}-page`}>
        <div className="flex items-center gap-2.5 lg:hidden">
          <span className="grid size-8 place-items-center rounded-md bg-primary font-heading text-sm font-bold text-primary-foreground">B2</span>
          <span className="font-heading text-lg font-semibold tracking-tight">Bill2Stock</span>
        </div>
        {mode === "sign-in" ? (
          <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp />
        ) : (
          <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" />
        )}
      </section>
    </div>
  );
}

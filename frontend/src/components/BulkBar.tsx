import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Floating bar shown while rows are ticked: count + actions + clear. */
export function BulkBar({ count, onClear, children, testid }: { count: number; onClear: () => void; children: ReactNode; testid: string }) {
  if (count === 0) return null;
  return (
    <div
      className="sticky bottom-4 z-30 mx-auto flex w-fit max-w-full flex-wrap items-center gap-2 rounded-xl border border-primary/40 bg-card/90 px-4 py-2.5 shadow-2xl shadow-black/40 backdrop-blur-xl animate-in fade-in slide-in-from-bottom-2 print:hidden"
      data-testid={testid}
    >
      <span className="font-mono text-sm" data-testid={`${testid}-count`}>{count} selected</span>
      <span className="h-5 w-px bg-border" />
      {children}
      <Button size="sm" variant="ghost" onClick={onClear} data-testid={`${testid}-clear`}><X className="size-4" /> Clear</Button>
    </div>
  );
}

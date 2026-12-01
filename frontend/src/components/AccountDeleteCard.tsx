import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useClerk } from "@clerk/react";
import { toast } from "sonner";
import { UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import type { OkResult } from "@/lib/types";

/** Self-service account deletion. Business records stay with the company (legal retention). */
export function AccountDeleteCard() {
  const { signOut } = useClerk();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const del = useMutation({
    mutationFn: () => apiPost<OkResult>("/me/delete", { confirm: text }),
    onSuccess: async () => {
      toast.success("Your account was deleted");
      await signOut({ redirectUrl: "/welcome" });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-card p-5" data-testid="account-delete-card">
      <div className="flex items-start gap-3">
        <UserX className="mt-0.5 size-5 text-red-400" />
        <div>
          <p className="font-medium">Delete my account</p>
          <p className="text-xs text-muted-foreground">Removes your login and access. Invoices, payments and GST records you created stay with the company, as the law requires.</p>
        </div>
      </div>
      <Button variant="outline" className="border-red-500/40 text-red-300 hover:bg-red-500/10" onClick={() => setOpen(true)} data-testid="account-delete-button">Delete account</Button>
      {open && (
        <Dialog open onOpenChange={(o) => !o && setOpen(false)}>
          <DialogContent data-testid="account-delete-dialog">
            <DialogHeader>
              <DialogTitle>Delete your account?</DialogTitle>
              <DialogDescription>This can't be undone. If you own companies, archive them first. Type DELETE to confirm.</DialogDescription>
            </DialogHeader>
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="DELETE" className="font-mono" data-testid="account-delete-confirm-input" />
            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>Keep my account</Button>
              <Button variant="destructive" disabled={text !== "DELETE" || del.isPending} onClick={() => del.mutate()} data-testid="account-delete-confirm-button">Delete forever</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

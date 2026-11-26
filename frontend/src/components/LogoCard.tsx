import { useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiDelete, apiPut } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { useCurrentCompany } from "@/lib/queries";
import { queryClient } from "@/lib/queryClient";
import type { CompanyOut } from "@/lib/types";

/** Shrink to ≤256px (keeps bills light) and return a data URL. */
function resize(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 256 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL("image/png"));
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => reject(new Error("That file isn't an image we can read"));
    img.src = URL.createObjectURL(file);
  });
}

export function LogoCard() {
  const { company } = useCurrentCompany();
  const input = useRef<HTMLInputElement>(null);
  const done = async () => queryClient.invalidateQueries({ queryKey: ["companies"] });
  const upload = useMutation({
    mutationFn: async (f: File) => apiPut<CompanyOut>("/company/logo", { data_url: await resize(f) }),
    onSuccess: async () => {
      toast.success("Logo saved — it now prints on your bills");
      await done();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: () => apiDelete<CompanyOut>("/company/logo"),
    onSuccess: async () => {
      toast.success("Logo removed");
      await done();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-5" data-testid="logo-card">
      <div className="grid size-16 place-items-center overflow-hidden rounded-lg border border-border bg-white">
        {company?.logo ? <img src={company.logo} alt="Company logo" className="max-h-full max-w-full object-contain" data-testid="logo-preview" /> : <ImagePlus className="size-6 text-slate-400" />}
      </div>
      <div className="flex-1">
        <p className="font-medium">Company logo</p>
        <p className="text-xs text-muted-foreground">Shown on bills, tax invoices and the company switcher. PNG or JPG; it's resized automatically.</p>
      </div>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" data-testid="logo-file-input"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = ""; }} />
      <Button variant="secondary" onClick={() => input.current?.click()} disabled={upload.isPending} data-testid="logo-upload-button">
        <ImagePlus className="size-4" /> {company?.logo ? "Change" : "Upload"}
      </Button>
      {company?.logo && <Button variant="ghost" size="icon" onClick={() => remove.mutate()} disabled={remove.isPending} data-testid="logo-remove-button" aria-label="Remove logo"><Trash2 className="size-4" /></Button>}
    </div>
  );
}

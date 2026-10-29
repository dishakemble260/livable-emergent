import { ApiError } from "./api";

export function money(n: number, currency = "₹"): string {
  return `${currency}${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function qty(n: number): string {
  return n.toLocaleString("en-IN", { maximumFractionDigits: 3 });
}

export function parseNum(v: unknown): number | null {
  if (v === null || v === undefined || typeof v === "boolean") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const cleaned = String(v).replace(/[^0-9.-]/g, "");
  if (!cleaned || cleaned === "-" || cleaned === ".") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const body = err.body as { detail?: unknown } | null;
    if (typeof body?.detail === "string") return body.detail;
    if (Array.isArray(body?.detail)) {
      const first = body.detail[0] as { msg?: string; loc?: unknown[] } | undefined;
      if (first?.msg) return `${first.loc?.slice(-1).join("") ?? "field"}: ${first.msg}`;
    }
    return `Request failed (${err.status})`;
  }
  return err instanceof Error ? err.message : "Something went wrong";
}

export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** Downscale any browser-readable image to a JPEG data URL (max side `max`px) for OCR upload. */
export function imageToJpegDataUrl(file: Blob | string, max = 2000): Promise<string> {
  return new Promise((resolve, reject) => {
    const isBlob = typeof file !== "string";
    const url = isBlob ? URL.createObjectURL(file) : file;
    const revoke = () => isBlob && URL.revokeObjectURL(url);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("Canvas not supported"));
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      revoke();
      resolve(canvas.toDataURL("image/jpeg", 0.88));
    };
    img.onerror = () => {
      revoke();
      reject(new Error("Could not open this image. Try a JPG or PNG photo."));
    };
    img.src = url;
  });
}

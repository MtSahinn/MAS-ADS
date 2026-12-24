import type { Platform } from "@/lib/db/schema";
import { AdsApiError } from "./errors";

export type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
export const obj = (v: unknown): Obj => (isObj(v) ? v : {});
export const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const str = (v: unknown): string | null =>
  typeof v === "string" && v !== "" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : null;

/** Sayı veya sayı metni ("123"). Yok, boş veya "-" ise null; bozuksa hata. */
export function numOrNull(platform: Platform, v: unknown): number | null {
  if (v === undefined || v === null || v === "" || v === "-") return null;
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isFinite(n)) throw new AdsApiError(platform, "unexpected");
  return n;
}
export const num = (platform: Platform, v: unknown) => numOrNull(platform, v) ?? 0;

/** int64 alanları JSON'da metin olarak gelir. */
export function int(platform: Platform, v: unknown): number {
  const n = num(platform, v);
  if (!Number.isSafeInteger(n)) throw new AdsApiError(platform, "unexpected");
  return n;
}
/** Ana para birimindeki tutar ("12.34") → mikro. */
export const toMicros = (platform: Platform, v: unknown) => Math.round(num(platform, v) * 1_000_000);

/** Sorguya veya URL'ye girecek kimlikler yalnızca rakam olabilir. */
export function numericId(platform: Platform, id: string): string {
  if (!/^\d{1,25}$/.test(id)) throw new AdsApiError(platform, "invalid", null, null, "için geçersiz hesap veya kampanya kimliği.");
  return id;
}

import { z } from "zod";
import type { DateRange } from "@/lib/contracts";
import type { Platform } from "@/lib/db/schema";

/** Tarihler her yerde "YYYY-MM-DD" metnidir; hesap UTC gece yarısı üzerinden yapılır, yaz saatinden etkilenmez. */
const DAY = 86_400_000;
export const MAX_RANGE_DAYS = 366;
const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
const toDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (d: string, n: number) => toDate(toMs(d) + n * DAY);
export const dayCount = (r: DateRange) => Math.round((toMs(r.to) - toMs(r.from)) / DAY) + 1;
export const listDays = (r: DateRange) => Array.from({ length: Math.max(0, dayCount(r)) }, (_, i) => addDays(r.from, i));
/** Aynı uzunlukta, seçilen dönemin hemen öncesinde biten dönem. */
export const previousRange = (r: DateRange): DateRange => ({ from: addDays(r.from, -dayCount(r)), to: addDays(r.from, -1) });

const istanbulDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" });
export const todayInIstanbul = (now: Date = new Date()) => istanbulDay.format(now);

export const PRESETS = ["7", "30", "90", "bu-ay", "gecen-ay"] as const;
export type Preset = (typeof PRESETS)[number];
export const PRESET_LABEL: Record<Preset, string> = {
  "7": "Son 7 gün", "30": "Son 30 gün", "90": "Son 90 gün", "bu-ay": "Bu ay", "gecen-ay": "Geçen ay",
};

/** "Son N gün" yarım kalan bugünü içermez; aksi halde önceki dönemle karşılaştırma hep düşük çıkar. */
export function presetRange(preset: Preset, today: string): DateRange {
  const monthStart = `${today.slice(0, 7)}-01`;
  if (preset === "bu-ay") return { from: monthStart, to: today };
  if (preset === "gecen-ay") {
    const to = addDays(monthStart, -1);
    return { from: `${to.slice(0, 7)}-01`, to };
  }
  return { from: addDays(today, -Number(preset)), to: addDays(today, -1) };
}

export type SearchParams = Record<string, string | string[] | undefined>;
export type Filters = {
  preset: Preset | "ozel"; range: DateRange; platform: Platform | null; currency: string | null;
  /** İstenen aralık değiştirildiyse kullanıcıya gösterilecek açıklama. */
  notice: string | null;
};

const isoDate = z.string().regex(/^20\d{2}-\d{2}-\d{2}$/).refine((d) => { const ms = toMs(d); return Number.isFinite(ms) && toDate(ms) === d; });
const preset = z.enum([...PRESETS, "ozel"]);
const platform = z.enum(["google", "meta", "tiktok", "linkedin", "ai"]);
const currency = z.string().regex(/^[A-Z]{3}$/);

/** Geçersiz hiçbir parametre hata üretmez; güvenli varsayılana düşer. */
export function parseFilters(sp: SearchParams, today: string = todayInIstanbul()): Filters {
  const p = preset.safeParse(sp.aralik);
  const common = { platform: platform.safeParse(sp.platform).data ?? null, currency: currency.safeParse(sp.para).data ?? null };
  if (p.data !== "ozel") {
    const chosen = p.data ?? "30";
    return { preset: chosen, range: presetRange(chosen, today), notice: null, ...common };
  }
  const from = isoDate.safeParse(sp.baslangic).data;
  let to = isoDate.safeParse(sp.bitis).data;
  if (!from || !to || from > to || from > today) {
    return { preset: "30", range: presetRange("30", today), notice: "Tarih aralığı geçersizdi, son 30 gün gösteriliyor.", ...common };
  }
  let notice: string | null = null;
  if (to > today) { to = today; notice = "Bitiş tarihi bugüne çekildi."; }
  let start = from;
  if (dayCount({ from, to }) > MAX_RANGE_DAYS) {
    start = addDays(to, -(MAX_RANGE_DAYS - 1));
    notice = `En fazla ${MAX_RANGE_DAYS} gün gösterilebilir; başlangıç tarihi ileri alındı.`;
  }
  return { preset: "ozel", range: { from: start, to }, notice, ...common };
}

/** Özet sayfasındaki işletme seçimi (?isletme=). Var olup olmadığına sorgu bakar. */
export const parseBusiness = (sp: SearchParams): string | null => z.uuid().safeParse(sp.isletme).data ?? null;

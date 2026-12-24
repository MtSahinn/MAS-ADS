import type { DateRange } from "@/lib/contracts";
import type { MetricKind } from "./metrics";

export const DASH = "—";
const cache = new Map<string, Intl.NumberFormat>();
function nf(key: string, opt: Intl.NumberFormatOptions) {
  let f = cache.get(key);
  if (!f) cache.set(key, (f = new Intl.NumberFormat("tr-TR", opt)));
  return f;
}

/*
 * Simge yeri ve kısaltmalar elle yazılır: Intl'in para, yüzde ve "compact" biçimleri Node ile tarayıcının
 * ICU sürümüne göre değişir ("₺12 B" / "12 B ₺") ve sayfa sunucu çıktısıyla uyuşmaz.
 */
const SYMBOL: Record<string, string> = { TRY: "₺", EUR: "€", USD: "$", GBP: "£" };
const UNITS: [number, string][] = [[1e9, " Mr"], [1e6, " Mn"], [1e3, " bin"]];
const decimal = (v: number, min: number, max: number) => nf(`${min}|${max}`, { minimumFractionDigits: min, maximumFractionDigits: max }).format(v);
const short = (v: number) => {
  // 999.950 → "1 Mn": eşik, yuvarlanmış değere göre seçilir.
  const [size, unit] = UNITS.find(([u]) => Math.round((v / u) * 10) >= 10)!;
  return decimal(v / size, 0, 1) + unit;
};

/** Birim para (mikro değil). Büyük tutarlarda kuruş gizlenir. */
export function formatAmount(v: number | null, currency: string, opt: { compact?: boolean; exact?: boolean } = {}): string {
  if (v === null) return DASH;
  const n = Math.abs(v);
  const digits = opt.exact || n < 1000 ? 2 : 0;
  const text = opt.compact ? (n >= 10_000 ? short(n) : decimal(n, 0, n < 10 ? 2 : 0)) : decimal(n, digits, digits);
  const symbol = SYMBOL[currency];
  return `${v < 0 ? "-" : ""}${symbol ? symbol + text : `${text} ${currency}`}`;
}
export const formatMicros = (v: number | null, currency: string, opt?: { compact?: boolean; exact?: boolean }) =>
  formatAmount(v === null ? null : v / 1e6, currency, opt);

export function formatNumber(v: number | null, opt: { compact?: boolean; digits?: number } = {}): string {
  if (v === null) return DASH;
  return opt.compact && v >= 10_000 ? short(v) : decimal(v, 0, opt.digits ?? 0);
}
export const formatPercent = (v: number | null, digits = 2) =>
  v === null ? DASH : `${v < 0 ? "-" : ""}%${decimal(Math.abs(v) * 100, digits, digits)}`;

export function formatMetric(v: number | null, kind: MetricKind, currency: string, compact = false): string {
  switch (kind) {
    case "money": return formatMicros(v, currency, { compact });
    case "value": return formatAmount(v, currency, { compact });
    case "count": return formatNumber(v, { compact });
    case "decimal": return formatNumber(v, { compact, digits: 1 });
    case "percent": return formatPercent(v);
    case "times": return v === null ? DASH : `${formatNumber(v, { digits: 2 })}x`;
  }
}

const dayFmt = new Intl.DateTimeFormat("tr-TR", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const shortFmt = new Intl.DateTimeFormat("tr-TR", { timeZone: "UTC", day: "numeric", month: "short" });
const stampFmt = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const formatDay = (d: string) => dayFmt.format(new Date(`${d}T00:00:00Z`));
export const formatDayShort = (d: string) => shortFmt.format(new Date(`${d}T00:00:00Z`));
export const formatRange = (r: DateRange) => (r.from === r.to ? formatDay(r.from) : `${formatDay(r.from)} – ${formatDay(r.to)}`);
export const formatStamp = (d: Date) => stampFmt.format(d);

/** "1.250,50", "1250,5", "1.250" ve "1250.50" yazımlarını kabul eder. Geçersizse veya sıfırsa null. */
export function parseMoneyToMicros(input: string): number | null {
  const s = input.replace(/[\s₺$€£]/g, "");
  let normal: string;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) normal = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d+([.,]\d{1,2})?$/.test(s)) normal = s.replace(",", ".");
  else return null;
  const micros = Math.round(Number(normal) * 1e6);
  return Number.isSafeInteger(micros) && micros > 0 ? micros : null;
}

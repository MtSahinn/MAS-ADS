import type { DateRange } from "@/lib/contracts";

const DAY = 86_400_000;

export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

export function assertRange(r: DateRange): DateRange {
  if (!isIsoDate(r.from) || !isIsoDate(r.to) || r.from > r.to) throw new RangeError("Geçersiz tarih aralığı.");
  return r;
}

/** Aralığı en çok `size` günlük parçalara böler (platformların aralık sınırları için). */
export function chunkRange(range: DateRange, size: number): DateRange[] {
  const { from, to } = assertRange(range);
  const out: DateRange[] = [];
  for (let start = from; start <= to; start = addDays(start, size)) {
    const end = addDays(start, size - 1);
    out.push({ from: start, to: end < to ? end : to });
  }
  return out;
}
export function eachDate(range: DateRange): string[] {
  const out: string[] = [];
  for (let d = range.from; d <= range.to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Verilen anın hesap saat dilimindeki tarihi. */
export function dateIn(timezone: string, at: Date = new Date()): string {
  const format = (timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
  try { return format(timezone); } catch { return format("Europe/Istanbul"); }
}

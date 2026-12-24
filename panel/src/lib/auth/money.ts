/** "1500", "1.500", "1500,50", "1.500,50", "1500.50" → mikro birim. Türkçe yazımda "1.500" bin beş yüzdür. */
export function parseMoneyToMicros(raw: string): number | null {
  const s = raw.replace(/[\s₺]/g, "");
  const m = /^([1-9]\d{0,2}(?:\.\d{3})+)(?:,(\d{1,2}))?$/.exec(s) ?? /^(\d{1,10})(?:[.,](\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const whole = Number(m[1]!.replaceAll(".", ""));
  if (whole > 1_000_000_000) return null;
  return whole * 1_000_000 + Number((m[2] ?? "").padEnd(2, "0")) * 10_000;
}

export const microsToInput = (micros: number | null) =>
  micros === null ? "" : (micros / 1_000_000).toLocaleString("tr-TR", { maximumFractionDigits: 2 });

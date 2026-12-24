/** Toplamlar. conversions null ise platform bu kırılımda dönüşüm vermiyordur; 0 değildir. */
export type Totals = { costMicros: number; impressions: number; clicks: number; conversions: number | null; conversionValue: number | null };
export type Metrics = Totals & {
  ctr: number | null; cpc: number | null; costPerConversion: number | null; roas: number | null;
};

export const EMPTY_TOTALS: Totals = { costMicros: 0, impressions: 0, clicks: 0, conversions: 0, conversionValue: 0 };

export const ratio = (a: number | null, b: number | null): number | null => (a === null || b === null || b === 0 ? null : a / b);

/** Oranlar daima toplamlardan hesaplanır, günlük oranların ortalaması alınmaz. Para alanları mikro birimdir. */
export function withRatios<T extends Totals>(x: T): T & Metrics {
  return {
    ...x,
    ctr: ratio(x.clicks, x.impressions),
    cpc: ratio(x.costMicros, x.clicks),
    costPerConversion: ratio(x.costMicros, x.conversions),
    // Değer hiç ölçülmemişse (ör. form, mesaj kampanyası) "0x" yanıltır: null → "—".
    roas: x.conversionValue ? ratio(x.conversionValue, x.costMicros / 1e6) : null,
  };
}

/** Göreli değişim (0,25 = %25 artış). Karşılaştırma mümkün değilse null. */
export const change = (now: number | null, before: number | null): number | null =>
  now === null || before === null || before === 0 ? null : (now - before) / before;

export type MetricKey = "costMicros" | "impressions" | "clicks" | "ctr" | "cpc" | "conversions" | "costPerConversion" | "conversionValue" | "roas";
export type MetricKind = "money" | "count" | "decimal" | "percent" | "times" | "value";
export const METRIC: Record<MetricKey, { label: string; kind: MetricKind; good: "up" | "down" | null }> = {
  costMicros: { label: "Harcama", kind: "money", good: null },
  impressions: { label: "Gösterim", kind: "count", good: null },
  clicks: { label: "Tıklama", kind: "count", good: "up" },
  ctr: { label: "Tıklama oranı (CTR)", kind: "percent", good: "up" },
  cpc: { label: "Tıklama maliyeti (TBM)", kind: "money", good: "down" },
  conversions: { label: "Dönüşüm", kind: "decimal", good: "up" },
  costPerConversion: { label: "Dönüşüm maliyeti", kind: "money", good: "down" },
  conversionValue: { label: "Dönüşüm değeri", kind: "value", good: "up" },
  roas: { label: "Reklam getirisi (ROAS)", kind: "times", good: "up" },
};

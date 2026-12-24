import { formatMetric } from "@/lib/reports/format";
import { METRIC, type MetricKey, type Metrics } from "@/lib/reports/metrics";
import { Delta } from "./delta";

const REST: MetricKey[] = ["conversions", "costPerConversion", "conversionValue", "roas", "impressions", "clicks", "ctr", "cpc"];

/** Harcama tek başına öne çıkar; diğer ölçüler kutusuz, sonuçtan erişime doğru sıralı bir tablodur. */
export function KpiStrip({ now, before, currency }: { now: Metrics; before: Metrics; currency: string }) {
  return (
    <dl className="grid gap-x-12 gap-y-6 py-2 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-end">
      <div>
        <dt className="text-sm text-soluk">{METRIC.costMicros.label}</dt>
        <dd className="mt-1 flex flex-wrap items-baseline gap-x-4">
          <span className="font-baslik text-5xl font-semibold tracking-[-0.03em] whitespace-nowrap sm:text-6xl">{formatMetric(now.costMicros, "money", currency)}</span>
          <span className="text-sm"><Delta now={now.costMicros} before={before.costMicros} good={METRIC.costMicros.good} /></span>
        </dd>
      </div>
      <div className="grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-4">
        {REST.map((k) => (
          <div key={k} className="min-w-0 border-t border-cizgi pt-2">
            <dt className="text-xs text-soluk">{METRIC[k].label}</dt>
            <dd className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5">
              <span className="sayi text-lg font-medium whitespace-nowrap">{formatMetric(now[k], METRIC[k].kind, currency)}</span>
              <span className="text-xs"><Delta now={now[k]} before={before[k]} good={METRIC[k].good} /></span>
            </dd>
          </div>
        ))}
      </div>
    </dl>
  );
}

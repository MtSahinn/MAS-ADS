import { PLATFORM_LABEL } from "@/lib/ads/platforms";
import type { Platform } from "@/lib/db/schema";
import { formatMetric, formatPercent } from "@/lib/reports/format";
import { METRIC, ratio, type MetricKey } from "@/lib/reports/metrics";
import type { PlatformRow } from "@/lib/reports/types";

/** Renk platforma aittir, sıraya değil. dataviz doğrulayıcısından tüm çiftler için geçti (#101319 zemin). */
export const PLATFORM_COLOR: Record<Platform, string> = { google: "#4f86e8", meta: "#c97a2e", tiktok: "#b9559b" };
const COLS: MetricKey[] = ["ctr", "conversions", "costPerConversion", "roas"];
const SHORT: Partial<Record<MetricKey, string>> = { ctr: "CTR", costPerConversion: "Dön. maliyeti", roas: "ROAS" };

export function PlatformSplit({ rows, currency }: { rows: PlatformRow[]; currency: string }) {
  const total = rows.reduce((n, r) => n + r.costMicros, 0);
  return (
    <ul className="divide-y divide-cizgi">
      {rows.map((r) => {
        const share = ratio(r.costMicros, total);
        return (
          <li key={r.platform} className="py-4 first:pt-0 last:pb-0">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-sm font-medium">{PLATFORM_LABEL[r.platform]}</h3>
              <p className="sayi text-sm"><span className="font-semibold">{formatMetric(r.costMicros, "money", currency)}</span> <span className="text-soluk">· pay {formatPercent(share, 0)}</span></p>
            </div>
            <div aria-hidden="true" className="mt-2 h-2"><div className="h-full min-w-0.5 rounded-r-[4px]" style={{ width: `${(share ?? 0) * 100}%`, background: PLATFORM_COLOR[r.platform] }} /></div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4 lg:grid-cols-2 2xl:grid-cols-4">
              {COLS.map((k) => (
                <div key={k} className="min-w-0"><dt className="text-xs text-soluk">{SHORT[k] ?? METRIC[k].label}</dt><dd className="sayi text-sm">{formatMetric(r[k], METRIC[k].kind, currency)}</dd></div>
              ))}
            </dl>
          </li>
        );
      })}
    </ul>
  );
}

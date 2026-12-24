import type { ReactNode } from "react";
import { Bilgi } from "@/components/ui/bilgi";
import { PLATFORM_COLOR, PLATFORM_LABEL } from "@/lib/ads/platforms";
import { formatMetric, formatMicros, formatNumber } from "@/lib/reports/format";
import { METRIC, METRIC_INFO, type MetricKey } from "@/lib/reports/metrics";
import type { SpendPlatform } from "@/lib/reports/spend";

const KEYS: MetricKey[] = ["costMicros", "clicks", "conversions", "costPerConversion"];
/** Bundan küçük fark yuvarlama kalıntısıdır (1 kuruş). */
const CENT = 10_000;

/** Harcaması olan platformların kutuları. Tek kutu tüm genişliği alır ve içi yan yana dizilir; tek sayıda kutuda ilki geniştir. */
export function SpendBoxes({ platforms, currency, action }: { platforms: SpendPlatform[]; currency: string; action?: ReactNode }) {
  return (
    <div className="grid gap-4 lg:gap-6 xl:grid-cols-2">
      {platforms.map((p, i) => (
        <section key={p.platform} aria-labelledby={`kutu-${p.platform}`} className={`@container min-w-0 rounded-[var(--radius-kart)] bg-yuzey p-5 ${i === 0 && platforms.length % 2 === 1 ? "xl:col-span-2" : ""}`}>
          <div className="mb-3 flex min-h-10 flex-wrap items-center justify-between gap-x-3">
            <h2 id={`kutu-${p.platform}`} className="flex items-center gap-2.5 text-lg font-semibold"><span aria-hidden="true" className="size-3 rounded-sm" style={{ background: PLATFORM_COLOR[p.platform] }} />{PLATFORM_LABEL[p.platform]}</h2>
            {i === 0 && action}
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 @md:grid-cols-4">
            {KEYS.map((k) => (
              <div key={k} className="min-w-0">
                <dt className="flex items-center gap-1.5 text-xs text-soluk">{METRIC[k].label}{i === 0 && <Bilgi label={METRIC[k].label}>{METRIC_INFO[k]}</Bilgi>}</dt>
                <dd className="sayi mt-0.5 font-medium">{formatMetric(p[k], METRIC[k].kind, currency)}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-5 grid gap-x-10 gap-y-5 @2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="min-w-0">
              {p.keywords
                ? <Rows title="Anahtar kelime" rows={p.keywords.rows} currency={currency} rest={p.keywords.restMicros >= CENT ? p.keywords.restMicros : null} />
                : <Rows title="Kampanya" rows={p.campaigns} currency={currency} />}
              {p.platform === "google" && !p.keywords && <p className="mt-2 text-xs text-soluk">Bu dönem için anahtar kelime verisi yok, en çok harcayan kampanyalar gösteriliyor.</p>}
            </div>
            {p.provinces.rows.length > 0
              ? <Rows title="İl" rows={p.provinces.rows} currency={currency} />
              : <p className="text-sm text-soluk">{p.provinces.reported ? "Harcamanın hangi illere gittiği bilinmiyor." : `${PLATFORM_LABEL[p.platform]} bu dönem için konum verisi vermedi.`}</p>}
          </div>
        </section>
      ))}
    </div>
  );
}

/** En çok harcanandan aza doğru kısa liste. rest: listedeki adlara bağlanamayan harcama. */
function Rows({ title, rows, currency, rest = null }: { title: string; rows: { name: string; costMicros: number; clicks?: number; owner?: string }[]; currency: string; rest?: number | null }) {
  const clicks = rows[0]?.clicks !== undefined, cell = "sayi py-1.5 pl-3 text-right align-top whitespace-nowrap";
  return (
    <table className="w-full self-start text-sm">
      <thead className="text-xs text-soluk">
        <tr className="border-b border-cizgi">
          <th scope="col" className="py-1.5 text-left font-medium">{title}</th>
          {clicks && <th scope="col" className="py-1.5 pl-3 text-right font-medium">Tıklama</th>}
          <th scope="col" className="py-1.5 pl-3 text-right font-medium">Harcama</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <th scope="row" className="w-full py-1.5 text-left align-top font-normal [overflow-wrap:anywhere]">{r.name}{r.owner && <span className="block text-xs text-soluk">{r.owner}</span>}</th>
            {clicks && <td className={`${cell} text-soluk`}>{formatNumber(r.clicks ?? null)}</td>}
            <td className={cell}>{formatMicros(r.costMicros, currency)}</td>
          </tr>
        ))}
        {rest !== null && (
          <tr className="border-t border-cizgi text-soluk">
            <th scope="row" colSpan={clicks ? 2 : 1} className="py-1.5 text-left align-top font-normal">Anahtar kelimesi olmayan harcama</th>
            <td className={cell}>{formatMicros(rest, currency)}</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

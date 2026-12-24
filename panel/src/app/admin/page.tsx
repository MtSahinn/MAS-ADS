import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Delta } from "@/components/panel/delta";
import { Empty } from "@/components/panel/empty";
import { FilterFrame } from "@/components/panel/filter-frame";
import { SpendBusinesses } from "@/components/panel/spend-businesses";
import { SpendOverview } from "@/components/panel/spend-overview";
import { Badge, buttonClass, Card, PageHeader } from "@/components/ui";
import { Bilgi } from "@/components/ui/bilgi";
import { PLATFORM_LABEL } from "@/lib/ads/platforms";
import { requireAdmin } from "@/lib/auth/session";
import { DASH, formatMetric, formatMicros, formatRange, formatStamp } from "@/lib/reports/format";
import { METRIC_INFO } from "@/lib/reports/metrics";
import { buildAttention, getOverview, type OverviewCustomer } from "@/lib/reports/overview";
import { parseBusiness, parseFilters, previousRange, todayInIstanbul, type SearchParams } from "@/lib/reports/range";
import { getSpend } from "@/lib/reports/spend";

export const metadata: Metadata = { title: "Özet" };

export default async function AdminHome({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAdmin();
  const now = new Date();
  const today = todayInIstanbul(now);
  const params = await searchParams;
  const filters = parseFilters(params, today);
  const [customers, { businesses, all, ...report }] = await Promise.all([
    getOverview(filters.range, today), getSpend(filters.range, { businessId: parseBusiness(params), currency: filters.currency }),
  ]);
  const attention = buildAttention(customers, filters.range, now);

  if (customers.length === 0) {
    return (
      <>
        <PageHeader title="Özet" />
        <Empty title="Henüz müşteri yok" action={<Link href="/admin/musteriler" className={buttonClass()}>Müşteri ekle</Link>}>İlk müşterinizi ekleyip reklam hesabını bağladığınızda harcama ve uyarılar burada toplanır.</Empty>
      </>
    );
  }
  return (
    <>
      <PageHeader title="Özet" description={`${formatRange(filters.range)}. Karşılaştırma: ${formatRange(previousRange(filters.range))}.`} />
      {filters.notice && <p role="status" className="mb-4 text-sm text-uyari">{filters.notice}</p>}
      {report.notFound && <p role="status" className="mb-4 text-sm text-uyari">Seçilen işletme bulunamadı, tüm işletmeler gösteriliyor.</p>}
      <FilterFrame filters={{ ...filters, platform: null }} today={today} keep={{ isletme: report.selected?.id ?? null }} currencies={report.currencies.map((c) => c.currency)} currency={report.currency}
        aside={<SpendBusinesses businesses={businesses} all={all} selected={report.selected?.id ?? null} />}
        below={(
        <div className="space-y-4 lg:space-y-6">
          <Card title={attention.length > 0 ? `İlgilenilmesi gerekenler (${attention.length})` : "İlgilenilmesi gerekenler"}>
            {attention.length === 0 ? <p className="text-sm text-soluk">Şu anda uyarı yok. Veri güncelleme, harcama ve dönüşüm maliyeti olağan görünüyor.</p> : (
              <ul className="divide-y divide-cizgi text-sm">
                {attention.map((a, i) => (
                  <li key={i} className="grid gap-x-4 gap-y-0.5 py-2.5 first:pt-0 last:pb-0 md:grid-cols-[12rem_minmax(0,1fr)]">
                    <Link href={`/admin/panel/${a.customerId}`} className="font-medium break-words text-ana hover:underline">{a.customerName}</Link>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2"><Badge tone={a.tone}>{a.tone === "bad" ? "Sorun" : "Uyarı"}</Badge><span className="font-medium">{a.title}</span></p>
                      <p className="mt-0.5 break-words text-soluk">{a.detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Müşteriler">
            <div tabIndex={0} role="region" aria-label="Müşteri tablosu, yatay kaydırılabilir" className="relative -mx-5 overflow-x-auto -outline-offset-2">
              <table className="w-full min-w-max text-sm">
                <thead className="border-b border-cizgi text-xs text-soluk">
                  <tr>
                    <th scope="col" className="sticky left-0 bg-yuzey py-2 pr-3 pl-5 text-left font-medium">Müşteri</th>
                    <InfoHead label="Harcama">{METRIC_INFO.costMicros}</InfoHead>
                    <InfoHead label="Dönüşüm">{METRIC_INFO.conversions}</InfoHead>
                    <InfoHead label="Dönüşüm maliyeti">{METRIC_INFO.costPerConversion}</InfoHead>
                    <InfoHead label="ROAS">{METRIC_INFO.roas}</InfoHead>
                    <InfoHead label="Bu ay / ay sonu tahmini">Ay başından dün akşama kadar harcanan tutar ve aynı hızla giderse ay sonunda ulaşacağı tutar.</InfoHead>
                    <th scope="col" className="py-2 pr-5 pl-3 text-left font-medium">Son güncelleme</th>
                  </tr>
                </thead>
                {customers.map((c) => <CustomerRows key={c.id} c={c} />)}
              </table>
            </div>
          </Card>
        </div>
        )}>
        <SpendOverview report={report} />
      </FilterFrame>
    </>
  );
}

const InfoHead = ({ label, children }: { label: string; children: ReactNode }) => (
  <th scope="col" abbr={label} className="px-3 text-right font-medium"><span className="inline-flex items-center gap-1.5">{label}<Bilgi label={label}>{children}</Bilgi></span></th>
);

function CustomerRows({ c }: { c: OverviewCustomer }) {
  const name = (rows: number) => (
    <th scope="rowgroup" rowSpan={rows} className="sticky left-0 w-44 max-w-44 bg-yuzey py-2.5 pr-3 pl-5 text-left align-top font-normal sm:w-64 sm:max-w-64">
      <Link href={`/admin/panel/${c.id}`} className="font-medium break-words text-ana hover:underline">{c.name}</Link>
      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-soluk">
        {!c.active && <Badge>Pasif</Badge>}
        {c.accounts.some((a) => a.demo) && <Badge>Demo</Badge>}
        {[...new Set(c.accounts.map((a) => PLATFORM_LABEL[a.platform].replace(" Ads", "")))].join(", ")}
      </span>
    </th>
  );
  if (c.lines.length === 0) {
    return <tbody className="border-b border-cizgi/60 last:border-0"><tr>{name(1)}<td colSpan={6} className="px-3 py-2.5 text-soluk">Reklam hesabı bağlı değil. <Link href="/admin/baglantilar" className="text-ana hover:underline">Hesap bağla</Link></td></tr></tbody>;
  }
  const synced = c.accounts.map((a) => a.lastSyncAt).filter((d): d is Date => d !== null).sort((a, b) => a.getTime() - b.getTime())[0];
  const cell = "sayi px-3 py-2.5 text-right align-top whitespace-nowrap";
  return (
    <tbody className="border-b border-cizgi/60 last:border-0">
      {c.lines.map((l, i) => (
        <tr key={l.currency}>
          {i === 0 && name(c.lines.length)}
          <td className={cell}>{formatMicros(l.current.costMicros, l.currency)}<span className="block text-xs"><Delta now={l.current.costMicros} before={l.previous.costMicros} good={null} /></span></td>
          <td className={cell}>{formatMetric(l.current.conversions, "decimal", l.currency)}<span className="block text-xs"><Delta now={l.current.conversions} before={l.previous.conversions} good="up" /></span></td>
          <td className={cell}>{formatMicros(l.current.costPerConversion, l.currency)}<span className="block text-xs"><Delta now={l.current.costPerConversion} before={l.previous.costPerConversion} good="down" /></span></td>
          <td className={cell}>{formatMetric(l.current.roas, "times", l.currency)}<span className="block text-xs"><Delta now={l.current.roas} before={l.previous.roas} good="up" /></span></td>
          <td className={cell}>{l.pace ? <>{formatMicros(l.pace.spentMicros, l.currency)}<span className="block text-xs text-soluk">tahmin {formatMicros(l.pace.projectedMicros, l.currency)}{l.pace.lastMonthMicros !== null && `, geçen ay ${formatMicros(l.pace.lastMonthMicros, l.currency)}`}</span></> : DASH}</td>
          {i === 0 && (
            <td rowSpan={c.lines.length} className="py-2.5 pr-5 pl-3 align-top whitespace-nowrap">
              {synced ? formatStamp(synced) : "Henüz yok"}
              {c.accounts.some((a) => a.syncError) && <span className="mt-1 block"><Badge tone="bad">Veri alınamadı</Badge></span>}
            </td>
          )}
        </tr>
      ))}
    </tbody>
  );
}

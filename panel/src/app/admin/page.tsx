import type { Metadata } from "next";
import Link from "next/link";
import { Delta } from "@/components/panel/delta";
import { Empty } from "@/components/panel/empty";
import { FilterFrame } from "@/components/panel/filter-frame";
import { Badge, buttonClass, Card, PageHeader } from "@/components/ui";
import { PLATFORM_LABEL } from "@/lib/ads/platforms";
import { requireAdmin } from "@/lib/auth/session";
import { DASH, formatMetric, formatMicros, formatRange, formatStamp } from "@/lib/reports/format";
import { buildAttention, getOverview, type OverviewCustomer } from "@/lib/reports/overview";
import { parseFilters, previousRange, todayInIstanbul, type SearchParams } from "@/lib/reports/range";

export const metadata: Metadata = { title: "Özet" };

export default async function AdminHome({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAdmin();
  const now = new Date();
  const today = todayInIstanbul(now);
  const filters = parseFilters(await searchParams, today);
  const customers = await getOverview(filters.range, today);
  const attention = buildAttention(customers, filters.range, now);

  // Aynı para birimindeki müşteriler toplanır; farklı para birimleri yan yana durur, toplanmaz.
  const totals = new Map<string, number>();
  for (const l of customers.flatMap((c) => c.lines)) totals.set(l.currency, (totals.get(l.currency) ?? 0) + l.current.costMicros);
  const spend = [...totals].filter(([, v]) => v > 0).map(([c, v]) => formatMicros(v, c)).join(" · ");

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
      <PageHeader title="Özet" description={`${formatRange(filters.range)}. Karşılaştırma: ${formatRange(previousRange(filters.range))}.${spend ? ` Yönetilen harcama: ${spend}.` : ""}`} />
      <FilterFrame filters={{ ...filters, platform: null, currency: null }} today={today}>
        {filters.notice && <p role="status" className="mb-4 text-sm text-uyari">{filters.notice}</p>}
        <div className="space-y-6">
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
                    <th scope="col" className="px-3 text-right font-medium">Harcama</th>
                    <th scope="col" className="px-3 text-right font-medium">Dönüşüm</th>
                    <th scope="col" className="px-3 text-right font-medium">Dönüşüm maliyeti</th>
                    <th scope="col" className="px-3 text-right font-medium">ROAS</th>
                    <th scope="col" className="px-3 text-right font-medium">Bu ay / ay sonu tahmini</th>
                    <th scope="col" className="py-2 pr-5 pl-3 text-left font-medium">Son güncelleme</th>
                  </tr>
                </thead>
                {customers.map((c) => <CustomerRows key={c.id} c={c} />)}
              </table>
            </div>
          </Card>
        </div>
      </FilterFrame>
    </>
  );
}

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

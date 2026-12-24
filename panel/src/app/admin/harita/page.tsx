import type { Metadata } from "next";
import Link from "next/link";
import { Empty } from "@/components/panel/empty";
import { FilterFrame } from "@/components/panel/filter-frame";
import { GeoMap } from "@/components/panel/geo-map";
import { Badge, buttonClass, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { getCustomerChoice } from "@/lib/customer-choice";
import { formatRange } from "@/lib/reports/format";
import { getMapAccounts } from "@/lib/reports/map";
import { getGeo } from "@/lib/reports/queries";
import { parseFilters, todayInIstanbul, type SearchParams } from "@/lib/reports/range";

export const metadata: Metadata = { title: "Harita" };

export default async function MapPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAdmin();
  const today = todayInIstanbul();
  const filters = parseFilters(await searchParams, today);
  const { selected } = await getCustomerChoice();
  const customerId = selected?.id ?? null;
  const { source, excludedDemo, platforms, currencies } = await getMapAccounts(customerId, filters.range, filters.platform);
  const currency = currencies.find((c) => c === filters.currency) ?? currencies[0] ?? null;

  const title = <span className="flex flex-wrap items-center gap-3">Harita{source === "demo" && <Badge tone="warn">Demo veri</Badge>}</span>;
  if (!source) {
    return (
      <>
        <PageHeader title={title} description={selected?.name ?? "Tüm müşteriler"} />
        <Empty title={selected ? `${selected.name} için bağlı reklam hesabı yok` : "Henüz reklam hesabı bağlanmadı"} action={<Link href="/admin/baglantilar" className={buttonClass()}>Hesap bağla</Link>}>Reklam hesabı bağlandığında reklamların ulaştığı yerler burada görünür.</Empty>
      </>
    );
  }
  const scope = currency && { customerId, source, range: filters.range, platform: filters.platform, currency };
  const [region, country, city, postal] = scope ? await Promise.all([getGeo(scope, "region"), getGeo(scope, "country"), getGeo(scope, "city"), getGeo(scope, "postal")]) : [];
  const notes = [
    excludedDemo && "Demo hesaplar haritaya dahil değil.",
    currencies.length > 1 && `Yalnızca ${currency} hesapları gösteriliyor, para birimleri birbirine eklenmez.`,
  ].filter(Boolean).join(" ");
  return (
    <>
      <PageHeader title={title} description={`${selected?.name ?? "Tüm müşteriler"}, ${formatRange(filters.range)}.`}>
        {selected && <Link href={`/admin/panel/${selected.id}`} className={buttonClass("secondary")}>Raporun tamamı</Link>}
      </PageHeader>
      <FilterFrame filters={filters} today={today} platforms={platforms} currencies={currencies} currency={currency}>
        {filters.notice && <p role="status" className="mb-4 text-sm text-uyari">{filters.notice}</p>}
        {!currency || !region || !country || !city || !postal
          ? <Empty title="Bu platformda bağlı hesap yok">Platform seçimini “Tüm platformlar” yapın.</Empty>
          : [region, country, city, postal].every((r) => r.rows.length === 0)
            ? <Empty title="Bu dönemde harita verisi yok">Seçilen tarihlerde konum bilgisi kaydedilmemiş. Daha geniş bir tarih aralığı deneyin.</Empty>
            : <GeoMap key={`${customerId}-${currency}`} reports={{ region, country, city, postal }} currency={currency} />}
        {notes && <p className="mt-4 text-sm text-soluk">{notes}</p>}
      </FilterFrame>
    </>
  );
}

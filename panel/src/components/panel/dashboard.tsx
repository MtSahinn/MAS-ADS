import Link from "next/link";
import { Badge, buttonClass, Card, PageHeader } from "@/components/ui";
import { formatRange } from "@/lib/reports/format";
import { getAccounts, getCampaigns, getCurrencies, getDaily, getGeo, getPlatformSplit, getTotals, pickCurrency, type Scope } from "@/lib/reports/queries";
import { parseFilters, previousRange, todayInIstanbul, type SearchParams } from "@/lib/reports/range";
import { AccountList, SyncNotices } from "./accounts";
import { CampaignTable, type ManageRights } from "./campaign-table";
import { Empty } from "./empty";
import { FilterFrame } from "./filter-frame";
import { GeoMap } from "./geo-map";
import { KpiStrip } from "./kpi-strip";
import { PlatformSplit } from "./platform-split";
import { TrendChart } from "./trend-chart";

type Customer = { id: string; name: string; active: boolean; canManage: boolean; maxDailyBudgetMicros: number | null; maxDailyBudgetCurrency: string };

/**
 * Müşteri ve yönetici aynı görünümü kullanır. Erişim denetimi çağıran sayfadadır:
 * /panel müşteriyi oturumdan, /admin/panel/[customerId] requireCustomerAccess'ten alır.
 */
export async function Dashboard({ customer, isAdmin, searchParams }: { customer: Customer; isAdmin: boolean; searchParams: SearchParams }) {
  const today = todayInIstanbul();
  const filters = parseFilters(searchParams, today);
  const before = previousRange(filters.range);
  const [accounts, currencies] = await Promise.all([getAccounts(customer.id, isAdmin), getCurrencies(customer.id, filters.range, filters.platform)]);

  const title = (
    <span className="flex flex-wrap items-center gap-3">
      {customer.name}
      {accounts.some((a) => a.source === "demo") && <Badge tone="warn">Demo veri</Badge>}
      {!customer.active && <Badge>Pasif müşteri</Badge>}
    </span>
  );
  if (accounts.length === 0) {
    return (
      <>
        <PageHeader title={title} />
        <Empty title="Henüz reklam hesabı bağlanmadı" action={isAdmin ? <Link href="/admin/baglantilar" className={buttonClass()}>Hesap bağla</Link> : undefined}>
          {isAdmin ? "Bu müşteriye bir Google, Meta veya TikTok reklam hesabı bağladığınızda raporlar burada görünür." : "Ajansınız reklam hesaplarınızı bağladığında harcama, sonuç ve harita bilgileriniz burada görünecek."}
        </Empty>
      </>
    );
  }

  const currency = pickCurrency(currencies, filters.currency);
  const rights: ManageRights | null = isAdmin || customer.canManage ? { isAdmin, capMicros: currency === customer.maxDailyBudgetCurrency ? customer.maxDailyBudgetMicros : null } : null;
  return (
    <>
      <PageHeader title={title} description={`${formatRange(filters.range)}. Karşılaştırma: ${formatRange(before)}.`} />
      <SyncNotices accounts={accounts} />
      <FilterFrame filters={filters} today={today} platforms={[...new Set(accounts.map((a) => a.platform))]} currencies={currencies.map((c) => c.currency)} currency={currency}>
        {filters.notice && <p role="status" className="mb-4 text-sm text-uyari">{filters.notice}</p>}
        {currency === null
          ? <Empty title="Bu platformda bağlı hesap yok">Diğer hesapların verisini görmek için platform filtresini “Tüm platformlar” yapın.</Empty>
          : <Report scope={{ customerId: customer.id, range: filters.range, platform: filters.platform, currency }} rights={rights} otherCurrencies={currencies.length > 1} />}
        <Card title="Bağlı hesaplar" className="mt-6"><AccountList accounts={accounts} isAdmin={isAdmin} /></Card>
      </FilterFrame>
    </>
  );
}

async function Report({ scope, rights, otherCurrencies }: { scope: Scope; rights: ManageRights | null; otherCurrencies: boolean }) {
  const past: Scope = { ...scope, range: previousRange(scope.range) };
  const [now, before, daily, dailyBefore, split, campaigns, region, country, city, postal] = await Promise.all([
    getTotals(scope), getTotals(past), getDaily(scope), getDaily(past), getPlatformSplit(scope), getCampaigns(scope), getGeo(scope, "region"), getGeo(scope, "country"), getGeo(scope, "city"), getGeo(scope, "postal"),
  ]);
  const { currency } = scope;
  return (
    <div className="space-y-6">
      {otherCurrencies && <p className="text-sm text-soluk">Yalnızca {currency} hesapları gösteriliyor. Farklı para birimleri toplanmaz; diğerleri için para birimini değiştirin.</p>}
      {now.hasData ? (
        <>
          <KpiStrip now={now} before={before} currency={currency} />
          <GeoMap reports={{ region, country, city, postal }} currency={currency} />
          <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Card title="Günlük seyir"><TrendChart current={daily} previous={dailyBefore} currency={currency} /></Card>
            <Card title="Platformlar"><PlatformSplit rows={split} currency={currency} /></Card>
          </div>
        </>
      ) : <Empty title="Bu dönemde veri yok">Seçilen tarihlerde kaydedilmiş gösterim veya harcama bulunmuyor. Daha geniş bir tarih aralığı deneyin.</Empty>}
      <Card title="Kampanyalar">
        {campaigns.length > 0 ? <CampaignTable rows={campaigns} currency={currency} manage={rights} /> : <p className="text-sm text-soluk">Bu hesaplarda kampanya bulunmuyor.</p>}
      </Card>
    </div>
  );
}

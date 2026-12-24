import "server-only";
import { NL_GEO, NL_PROVINCE, TR_GEO } from "@/lib/ads/regions";
import { and, asc, between, desc, eq, sql, type SQL } from "drizzle-orm";
import type { DateRange } from "@/lib/contracts";
import { getDb, t } from "@/lib/db";
import type { GeoLevel, Platform } from "@/lib/db/schema";
import { EMPTY_TOTALS, withRatios, type Metrics } from "./metrics";
import { listDays } from "./range";
import type { AccountStatus, CampaignRow, CurrencyOption, DailyPoint, GeoReport, PlatformRow } from "./types";

/** Her sorgu müşteri ve para birimiyle sınırlıdır; farklı para birimleri hiçbir yerde toplanmaz. */
export type Scope = { customerId: string; range: DateRange; currency: string; platform?: Platform | null };

/** Harita bütün müşterileri de gösterebilir (customerId null). Yalnızca yönetici sayfası null verir. */
export type GeoScope = Omit<Scope, "customerId"> & { customerId: string | null; source?: "live" | "demo" };

const { adAccounts: acc, campaigns: camp, dailyMetrics: dm, geoMetrics: geo } = t;

/** bigint toplamı PostgreSQL'de numeric (metin) döner; float8 2^53'e kadar tam sayıdır. */
const sum = (col: unknown) => sql<number>`coalesce(sum(${col}), 0)::float8`;
const dailySums = {
  costMicros: sum(dm.costMicros), impressions: sum(dm.impressions), clicks: sum(dm.clicks),
  conversions: sum(dm.conversions), conversionValue: sum(dm.conversionValue),
};

const accountScope = (s: Pick<Scope, "customerId" | "currency" | "platform">): SQL =>
  and(eq(acc.customerId, s.customerId), eq(acc.currency, s.currency), s.platform ? eq(acc.platform, s.platform) : undefined)!;
const dailyScope = (s: Scope) => and(accountScope(s), between(dm.date, s.range.from, s.range.to));

/** Müşterinin para birimleri, dönemde en çok harcanan önce. */
export async function getCurrencies(customerId: string, range: DateRange, platform?: Platform | null): Promise<CurrencyOption[]> {
  const db = await getDb();
  const cost = sum(dm.costMicros);
  return db.select({ currency: acc.currency, costMicros: cost }).from(acc)
    .leftJoin(dm, and(eq(dm.adAccountId, acc.id), between(dm.date, range.from, range.to)))
    .where(and(eq(acc.customerId, customerId), platform ? eq(acc.platform, platform) : undefined))
    .groupBy(acc.currency).orderBy(desc(cost), asc(acc.currency));
}
export const pickCurrency = (options: CurrencyOption[], wanted: string | null) =>
  options.find((o) => o.currency === wanted)?.currency ?? options[0]?.currency ?? null;

export async function getTotals(s: Scope): Promise<Metrics & { hasData: boolean }> {
  const db = await getDb();
  const [row] = await db.select({ ...dailySums, rows: sql<number>`count(*)::int` }).from(dm)
    .innerJoin(acc, eq(acc.id, dm.adAccountId)).where(dailyScope(s));
  const { rows, ...totals } = row!;
  return { ...withRatios(totals), hasData: rows > 0 };
}

/** Eksik günler 0 ile doldurulur; dizi her zaman aralıktaki gün sayısı kadardır. */
export async function getDaily(s: Scope): Promise<DailyPoint[]> {
  const db = await getDb();
  const rows = await db.select({ date: dm.date, ...dailySums }).from(dm)
    .innerJoin(acc, eq(acc.id, dm.adAccountId)).where(dailyScope(s)).groupBy(dm.date);
  const byDate = new Map(rows.map((r) => [r.date, r]));
  return listDays(s.range).map((date) => withRatios(byDate.get(date) ?? { date, ...EMPTY_TOTALS }));
}

export async function getPlatformSplit(s: Scope): Promise<PlatformRow[]> {
  const db = await getDb();
  const rows = await db.select({ platform: acc.platform, ...dailySums }).from(dm)
    .innerJoin(acc, eq(acc.id, dm.adAccountId)).where(dailyScope(s)).groupBy(acc.platform).orderBy(desc(dailySums.costMicros));
  return rows.map(withRatios);
}

/** Dönemde verisi olmayan kampanyalar da listelenir; silinmiş olanlar yalnızca verisi varsa görünür. */
export async function getCampaigns(s: Scope): Promise<CampaignRow[]> {
  const db = await getDb();
  const rows = await db.select({
    id: camp.id, name: camp.name, status: camp.status, platform: acc.platform, accountName: acc.name,
    demo: sql<boolean>`${acc.source} = 'demo'`, dailyBudgetMicros: camp.dailyBudgetMicros, budgetShared: camp.budgetShared, ...dailySums,
  }).from(camp).innerJoin(acc, eq(acc.id, camp.adAccountId))
    .leftJoin(dm, and(eq(dm.campaignId, camp.id), between(dm.date, s.range.from, s.range.to)))
    .where(accountScope(s)).groupBy(camp.id, acc.id)
    .having(sql`${camp.status} <> 'removed' or count(${dm.date}) > 0`)
    .orderBy(desc(dailySums.costMicros), asc(camp.name));
  return rows.map(withRatios);
}

/** Hollanda ve Türkiye kayıtlarının üst birimleri. Diğer kodlarda boştur. */
function placeOf(code: string): { parents: string[]; place: string | null } {
  // İlçesi belirsiz kaydın da ili bilinir: "?TR-34:İstanbul (ilçesi belirsiz)"
  const il = TR_GEO.districts.get(code)?.province ?? /^\?(TR-\d{2}):/.exec(code)?.[1];
  if (il) return { parents: [il], place: TR_GEO.provinces.get(il) ?? null };
  const gemeente = NL_GEO.gemeenten.get(/^NL-\d{4}$/.test(code) ? NL_GEO.postcodes[code.slice(3)]?.[0] ?? "" : code);
  if (!gemeente) return { parents: [], place: null };
  const province = NL_PROVINCE.get(gemeente.province) ?? "";
  return gemeente.code === code ? { parents: [gemeente.province], place: province } : { parents: [gemeente.code, gemeente.province], place: gemeente.name };
}

export async function getGeo(s: GeoScope, level: GeoLevel): Promise<GeoReport> {
  const db = await getDb();
  const where = and(
    s.customerId === null ? undefined : eq(acc.customerId, s.customerId), eq(acc.currency, s.currency),
    s.platform ? eq(acc.platform, s.platform) : undefined, s.source ? eq(acc.source, s.source) : undefined,
    eq(geo.level, level), between(geo.date, s.range.from, s.range.to),
  );
  const [rows, coverage] = await Promise.all([
    db.select({
      code: geo.code, name: sql<string>`max(${geo.name})`, costMicros: sum(geo.costMicros), impressions: sum(geo.impressions), clicks: sum(geo.clicks),
      // coalesce yok: tüm satırlar null ise toplam null kalır ("platform vermiyor"), 0 olmaz.
      conversions: sql<number | null>`sum(${geo.conversions})::float8`,
      conversionsPartial: sql<boolean>`(bool_or(${geo.conversions} is null) and bool_or(${geo.conversions} is not null))`,
    }).from(geo).innerJoin(acc, eq(acc.id, geo.adAccountId)).where(where).groupBy(geo.code).orderBy(desc(sum(geo.costMicros)), asc(geo.code)),
    db.select({ platform: acc.platform, some: sql<boolean>`bool_or(${geo.conversions} is not null)`, missing: sql<boolean>`bool_or(${geo.conversions} is null)` })
      .from(geo).innerJoin(acc, eq(acc.id, geo.adAccountId)).where(where).groupBy(acc.platform).orderBy(acc.platform),
  ]);
  return {
    level,
    platforms: coverage.map((c) => c.platform),
    rows: rows.map((r) => withRatios({ ...r, conversionValue: null, ...placeOf(r.code) })),
    withoutConversions: coverage.filter((c) => c.missing).map((c) => c.platform),
    withConversions: coverage.filter((c) => c.some).map((c) => c.platform),
  };
}

/** Hata metni yalnızca includeErrorDetails true ise döner; müşteri sayfasına hiç gönderilmez. */
export async function getAccounts(customerId: string, includeErrorDetails: boolean): Promise<AccountStatus[]> {
  const db = await getDb();
  const rows = await db.select({
    id: acc.id, name: acc.name, platform: acc.platform, currency: acc.currency, source: acc.source, lastSyncAt: acc.lastSyncAt, error: acc.lastSyncError,
  }).from(acc).where(eq(acc.customerId, customerId)).orderBy(asc(acc.platform), asc(acc.name));
  return rows.map(({ error, ...a }) => ({ ...a, syncFailed: !!error, syncError: includeErrorDetails ? error : null }));
}

export async function getCustomer(customerId: string) {
  const db = await getDb();
  const [c] = await db.select({
    id: t.customers.id, name: t.customers.name, active: t.customers.active, canManage: t.customers.canManage,
    maxDailyBudgetMicros: t.customers.maxDailyBudgetMicros, maxDailyBudgetCurrency: t.customers.maxDailyBudgetCurrency,
  }).from(t.customers).where(eq(t.customers.id, customerId));
  return c ?? null;
}

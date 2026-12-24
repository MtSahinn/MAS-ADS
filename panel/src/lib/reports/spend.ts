import "server-only";
import { and, asc, between, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { PLATFORMS } from "@/lib/ads/platforms";
import type { DateRange } from "@/lib/contracts";
import { getDb, t } from "@/lib/db";
import type { Platform } from "@/lib/db/schema";
import { EMPTY_TOTALS, ratio, withRatios, type Metrics } from "./metrics";
import { addDays } from "./range";
import type { CurrencyOption } from "./types";

/**
 * Yönetici özetinin üst bölümü: hangi platforma ne kadar harcandı, en çok hangi ilde.
 * Gerçek hesap varken demo tutarları toplama girmez; bir işletmede ikisi de varsa yalnızca gerçek olan sayılır.
 */
export type SpendBusiness = {
  id: string; name: string; active: boolean; hasAccounts: boolean;
  /** Gösterilen tutarlar demo hesaptan geliyor. */
  demo: boolean;
  /** Dönemde harcanan, para birimi başına; en yüksek önce. Harcama yoksa boş. */
  lines: CurrencyOption[];
};
export type Province = { code: string; name: string; costMicros: number };
export type ProvinceSpend = {
  /** En çok harcanan ilk üç il. */
  rows: Province[];
  /** İlk ille aynı tutarda olan diğer il sayısı. */
  tied: number;
  /** false: platform bu dönem için hiç konum verisi göndermedi. */
  reported: boolean;
  /** Harcamanın ile bağlanamayan payı (0–1). */
  unknownShare: number;
};
/** owner: birden çok işletme gösterilirken kampanyanın işletmesi. */
export type SpendItem = { name: string; costMicros: number; clicks: number; owner?: string };
export type SpendPlatform = Metrics & {
  platform: Platform;
  /** none: seçimde bu platformda hesap yok. other: hesap var ama yalnızca başka para biriminde. */
  status: "none" | "other" | "connected";
  otherCurrencies: string[];
  share: number;
  provinces: ProvinceSpend;
  campaigns: SpendItem[];
  /** null: bu dönem için anahtar kelime verisi yok. restMicros: kelimeye bağlanmayan harcama (ör. Performance Max). */
  keywords: { rows: SpendItem[]; restMicros: number } | null;
};
export type SpendReport = {
  businesses: SpendBusiness[];
  /** "Tüm işletmeler" satırı. */
  all: { demo: boolean; lines: CurrencyOption[] };
  selected: SpendBusiness | null;
  /** İstenen işletme bulunamadı; tümü gösteriliyor. */
  notFound: boolean;
  demo: boolean;
  /** Seçimde toplama katılmayan demo hesap var. */
  excludedDemo: boolean;
  /** null: seçimde reklam hesabı yok. */
  currency: string | null;
  currencies: CurrencyOption[];
  totalMicros: number;
  provinces: ProvinceSpend;
  /** Daima beşi de, PLATFORMS sırasında. */
  platforms: SpendPlatform[];
  /** Harcama yoksa bakılacak dönem: son harcama gününde biten en fazla 30 gün. */
  lastSpend: DateRange | null;
};

const TOP_KEYWORDS = 5, TOP_CAMPAIGNS = 3, TOP_PROVINCES = 3;
const sum = (col: unknown) => sql<number>`coalesce(sum(${col}), 0)::float8`;
const { adAccounts: acc, campaigns: camp, customers, dailyMetrics: dm, geoMetrics: geo, keywordMetrics: kw } = t;

/** Para birimleri birbirine eklenmez: her biri kendi satırında, en yüksek önce. */
function byCurrency(rows: { currency: string; costMicros: number }[]): CurrencyOption[] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.currency, (m.get(r.currency) ?? 0) + r.costMicros);
  return [...m].map(([currency, costMicros]) => ({ currency, costMicros })).sort((a, b) => b.costMicros - a.costMicros || a.currency.localeCompare(b.currency));
}

/** Eşleşmeyen bölgeler ("?" ile başlar) il sayılmaz, yalnızca bilinmeyen paya girer. */
function provinceSpend(rows: Province[], totalMicros: number): ProvinceSpend {
  const m = new Map<string, Province>();
  for (const r of rows) {
    if (r.code.startsWith("?") || r.costMicros <= 0) continue;
    const o = m.get(r.code);
    m.set(r.code, o ? { ...o, costMicros: o.costMicros + r.costMicros } : { code: r.code, name: r.name, costMicros: r.costMicros });
  }
  const list = [...m.values()].sort((a, b) => b.costMicros - a.costMicros || a.name.localeCompare(b.name, "tr"));
  const known = list.reduce((n, r) => n + r.costMicros, 0);
  return {
    rows: list.slice(0, TOP_PROVINCES), tied: list.filter((r) => r.costMicros === list[0]!.costMicros).length - (list.length ? 1 : 0),
    reported: rows.length > 0, unknownShare: Math.max(0, 1 - (ratio(known, totalMicros) ?? 1)),
  };
}

export async function getSpend(range: DateRange, want: { businessId: string | null; currency: string | null }): Promise<SpendReport> {
  const db = await getDb();
  const [people, accounts, sums] = await Promise.all([
    db.select({ id: customers.id, name: customers.name, active: customers.active }).from(customers).orderBy(asc(customers.name)),
    db.select({ id: acc.id, customerId: acc.customerId, platform: acc.platform, currency: acc.currency, source: acc.source }).from(acc),
    db.select({
      id: dm.adAccountId, costMicros: sum(dm.costMicros), impressions: sum(dm.impressions), clicks: sum(dm.clicks),
      conversions: sum(dm.conversions), conversionValue: sum(dm.conversionValue),
    }).from(dm).where(between(dm.date, range.from, range.to)).groupBy(dm.adAccountId),
  ]);
  const totalsOf = new Map(sums.map(({ id, ...x }) => [id, x]));
  const full = accounts.map((a) => ({ ...a, totals: totalsOf.get(a.id) ?? EMPTY_TOTALS }));
  type Account = (typeof full)[number];
  /** Gerçek hesap varsa yalnızca onlar, yoksa demo hesaplar. */
  const scopeOf = (list: Account[]) => {
    const live = list.filter((a) => a.source === "live");
    return { used: live.length ? live : list, demo: live.length === 0 && list.length > 0, excludedDemo: live.length > 0 && live.length < list.length };
  };
  const linesOf = (list: Account[]) => byCurrency(list.map((a) => ({ currency: a.currency, costMicros: a.totals.costMicros }))).filter((l) => l.costMicros > 0);

  const businesses = people.map((p): SpendBusiness => {
    const { used, demo } = scopeOf(full.filter((a) => a.customerId === p.id));
    return { ...p, hasAccounts: used.length > 0, demo, lines: linesOf(used) };
  }).sort((a, b) => Number(a.demo) - Number(b.demo)); // gerçek işletmeler önce; ad sırası korunur
  const everything = scopeOf(full);
  const selected = businesses.find((b) => b.id === want.businessId) ?? null;
  const scope = selected ? scopeOf(full.filter((a) => a.customerId === selected.id)) : everything;

  const currencies = byCurrency(scope.used.map((a) => ({ currency: a.currency, costMicros: a.totals.costMicros })));
  const currency = currencies.find((c) => c.currency === want.currency)?.currency ?? currencies[0]?.currency ?? null;
  const shown = scope.used.filter((a) => a.currency === currency), ids = shown.map((a) => a.id);
  const totalMicros = shown.reduce((n, a) => n + a.totals.costMicros, 0);

  const [regions, campaigns, words, spent] = ids.length === 0 ? [[], [], [], []] : await Promise.all([
    db.select({ platform: acc.platform, code: geo.code, name: sql<string>`max(${geo.name})`, costMicros: sum(geo.costMicros) })
      .from(geo).innerJoin(acc, eq(acc.id, geo.adAccountId))
      .where(and(inArray(geo.adAccountId, ids), eq(geo.level, "region"), between(geo.date, range.from, range.to))).groupBy(acc.platform, geo.code),
    db.select({ platform: acc.platform, name: camp.name, owner: customers.name, costMicros: sum(dm.costMicros), clicks: sum(dm.clicks) })
      .from(dm).innerJoin(camp, eq(camp.id, dm.campaignId)).innerJoin(acc, eq(acc.id, dm.adAccountId)).innerJoin(customers, eq(customers.id, acc.customerId))
      .where(and(inArray(dm.adAccountId, ids), between(dm.date, range.from, range.to))).groupBy(acc.platform, camp.id, customers.id)
      .having(sql`sum(${dm.costMicros}) > 0`).orderBy(desc(sum(dm.costMicros)), asc(camp.name)),
    // totalMicros sınırdan önce hesaplanır: ilk beşin değil, bütün kelimelerin toplamıdır.
    db.select({ name: kw.keyword, costMicros: sum(kw.costMicros), clicks: sum(kw.clicks), totalMicros: sql<number>`(sum(sum(${kw.costMicros})) over ())::float8` })
      .from(kw).innerJoin(acc, eq(acc.id, kw.adAccountId))
      .where(and(inArray(kw.adAccountId, ids), eq(acc.platform, "google"), between(kw.date, range.from, range.to))).groupBy(kw.keyword)
      .having(sql`sum(${kw.costMicros}) > 0`).orderBy(desc(sum(kw.costMicros)), asc(kw.keyword)).limit(TOP_KEYWORDS),
    totalMicros > 0 ? [] : db.select({ from: sql<string | null>`min(${dm.date})::text`, to: sql<string | null>`max(${dm.date})::text` })
      .from(dm).where(and(inArray(dm.adAccountId, ids), gt(dm.costMicros, 0))),
  ]);

  const platforms = PLATFORMS.map((platform): SpendPlatform => {
    const own = shown.filter((a) => a.platform === platform);
    const others = scope.used.filter((a) => a.platform === platform && a.currency !== currency);
    const add = (k: "costMicros" | "impressions" | "clicks" | "conversions" | "conversionValue") => own.reduce((n, a) => n + (a.totals[k] ?? 0), 0);
    const totals = withRatios({ costMicros: add("costMicros"), impressions: add("impressions"), clicks: add("clicks"), conversions: add("conversions"), conversionValue: add("conversionValue") });
    return {
      ...totals, platform, status: own.length ? "connected" : others.length ? "other" : "none",
      otherCurrencies: [...new Set(others.map((a) => a.currency))].sort(), share: ratio(totals.costMicros, totalMicros) ?? 0,
      provinces: provinceSpend(regions.filter((r) => r.platform === platform), totals.costMicros),
      campaigns: campaigns.filter((c) => c.platform === platform).slice(0, TOP_CAMPAIGNS).map(({ name, owner, costMicros, clicks }) => ({ name, costMicros, clicks, ...(selected ? {} : { owner }) })),
      keywords: platform === "google" && words.length > 0
        ? { rows: words.map(({ name, costMicros, clicks }) => ({ name, costMicros, clicks })), restMicros: Math.max(0, totals.costMicros - words[0]!.totalMicros) } : null,
    };
  });
  const last = spent[0];
  return {
    businesses, all: { demo: everything.demo, lines: linesOf(everything.used) }, selected, notFound: want.businessId !== null && !selected,
    demo: scope.demo, excludedDemo: scope.excludedDemo, currency, currencies, totalMicros,
    provinces: provinceSpend(regions, totalMicros), platforms,
    lastSpend: last?.from && last.to ? { from: last.from > addDays(last.to, -29) ? last.from : addDays(last.to, -29), to: last.to } : null,
  };
}

import "server-only";
import { asc, between, eq, or, sql } from "drizzle-orm";
import type { DateRange } from "@/lib/contracts";
import { PLATFORM_LABEL } from "@/lib/ads/platforms";
import { getDb, t } from "@/lib/db";
import type { Platform } from "@/lib/db/schema";
import { formatMicros, formatNumber, formatPercent } from "./format";
import { change, ratio, withRatios, type Metrics } from "./metrics";
import { addDays, dayCount, presetRange, previousRange } from "./range";

export const CPA_ALERT = 0.3;
export const PACE_ALERT = 0.25;
const PACE_MIN_DAYS = 5;
const STALE_DAYS = 3;
/** Harcama uyarısı yalnızca veri bu kadar tazeyse verilir. */
const FRESH_DAYS = 1.5;

export type Pace = {
  spentMicros: number; elapsedDays: number; monthDays: number; projectedMicros: number;
  /** Geçen ayın tamamına ait veri yoksa null: eksik ayla karşılaştırma yanıltır. */
  lastMonthMicros: number | null;
};
export type OverviewLine = { currency: string; current: Metrics; previous: Metrics; pace: Pace | null };
export type OverviewAccount = {
  id: string; name: string; platform: Platform; demo: boolean; lastSyncAt: Date | null; syncError: string | null;
  activeCampaigns: number; recentSpendMicros: number;
};
export type OverviewCustomer = { id: string; name: string; active: boolean; lines: OverviewLine[]; accounts: OverviewAccount[] };
export type AttentionKind = "sync" | "stale" | "no-spend" | "cpa" | "pace";
export type Attention = { kind: AttentionKind; tone: "bad" | "warn"; customerId: string; customerName: string; title: string; detail: string };

/** Ayın tamamlanan günlerine göre ay sonu tahmini. Ayın ilk günü henüz tamamlanan gün olmadığından null. */
export function monthPace(spentMicros: number, lastMonthMicros: number | null, today: string): Pace | null {
  const elapsedDays = Number(today.slice(8)) - 1;
  if (elapsedDays < 1) return null;
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  const monthDays = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { spentMicros, elapsedDays, monthDays, projectedMicros: Math.round((spentMicros / elapsedDays) * monthDays), lastMonthMicros };
}

export async function getOverview(range: DateRange, today: string): Promise<OverviewCustomer[]> {
  const db = await getDb();
  const { adAccounts: acc, campaigns: camp, dailyMetrics: dm, customers } = t;
  const prev = previousRange(range);
  const lastMonth = presetRange("gecen-ay", today);
  const month: DateRange = { from: `${today.slice(0, 7)}-01`, to: addDays(today, -1) };
  const within = (r: DateRange) => sql`${dm.date} between ${r.from}::date and ${r.to}::date`;
  const part = (col: unknown, r: DateRange) => sql<number>`coalesce(sum(${col}) filter (where ${within(r)}), 0)::float8`;
  const totals = (r: DateRange) => ({
    costMicros: part(dm.costMicros, r), impressions: part(dm.impressions, r), clicks: part(dm.clicks, r),
    conversions: part(dm.conversions, r), conversionValue: part(dm.conversionValue, r),
  });
  const c = totals(range), p = totals(prev);

  const [people, accounts, activeCounts, recent, sums, firsts] = await Promise.all([
    db.select({ id: customers.id, name: customers.name, active: customers.active }).from(customers).orderBy(asc(customers.name)),
    db.select({ id: acc.id, customerId: acc.customerId, name: acc.name, platform: acc.platform, currency: acc.currency, source: acc.source, lastSyncAt: acc.lastSyncAt, syncError: acc.lastSyncError })
      .from(acc).orderBy(asc(acc.platform), asc(acc.name)),
    db.select({ id: camp.adAccountId, n: sql<number>`count(*)::int` }).from(camp).where(eq(camp.status, "active")).groupBy(camp.adAccountId),
    db.select({ id: dm.adAccountId, cost: sql<number>`coalesce(sum(${dm.costMicros}), 0)::float8` }).from(dm)
      .where(between(dm.date, addDays(today, -STALE_DAYS), today)).groupBy(dm.adAccountId),
    db.select({
      customerId: acc.customerId, currency: acc.currency,
      cCost: c.costMicros, cImp: c.impressions, cClk: c.clicks, cConv: c.conversions, cVal: c.conversionValue,
      pCost: p.costMicros, pImp: p.impressions, pClk: p.clicks, pConv: p.conversions, pVal: p.conversionValue,
      month: part(dm.costMicros, month), lastMonth: part(dm.costMicros, lastMonth),
    }).from(dm).innerJoin(acc, eq(acc.id, dm.adAccountId))
      .where(or(within(range), within(prev), within(month), within(lastMonth))).groupBy(acc.customerId, acc.currency),
    db.select({ customerId: acc.customerId, currency: acc.currency, first: sql<string>`min(${dm.date})::text` })
      .from(dm).innerJoin(acc, eq(acc.id, dm.adAccountId)).groupBy(acc.customerId, acc.currency),
  ]);

  const activeById = new Map(activeCounts.map((r) => [r.id, r.n]));
  const recentById = new Map(recent.map((r) => [r.id, r.cost]));
  const key = (id: string, cur: string) => `${id}|${cur}`;
  const sumByKey = new Map(sums.map((r) => [key(r.customerId, r.currency), r]));
  const firstByKey = new Map(firsts.map((r) => [key(r.customerId, r.currency), r.first]));

  return people.map((person) => {
    const own = accounts.filter((a) => a.customerId === person.id);
    const lines = [...new Set(own.map((a) => a.currency))].map((currency): OverviewLine => {
      const r = sumByKey.get(key(person.id, currency));
      const first = firstByKey.get(key(person.id, currency));
      return {
        currency,
        current: withRatios({ costMicros: r?.cCost ?? 0, impressions: r?.cImp ?? 0, clicks: r?.cClk ?? 0, conversions: r?.cConv ?? 0, conversionValue: r?.cVal ?? 0 }),
        previous: withRatios({ costMicros: r?.pCost ?? 0, impressions: r?.pImp ?? 0, clicks: r?.pClk ?? 0, conversions: r?.pConv ?? 0, conversionValue: r?.pVal ?? 0 }),
        pace: r ? monthPace(r.month, first && first <= lastMonth.from ? r.lastMonth : null, today) : null,
      };
    }).sort((a, b) => b.current.costMicros - a.current.costMicros);
    return {
      ...person, lines,
      accounts: own.map((a) => ({
        id: a.id, name: a.name, platform: a.platform, demo: a.source === "demo", lastSyncAt: a.lastSyncAt, syncError: a.syncError || null,
        activeCampaigns: activeById.get(a.id) ?? 0, recentSpendMicros: recentById.get(a.id) ?? 0,
      })),
    };
  });
}

/** Pasif müşteriler için uyarı üretilmez. Önce hatalar, sonra uyarılar. */
export function buildAttention(customers: OverviewCustomer[], range: DateRange, now: Date): Attention[] {
  const out: Attention[] = [];
  for (const cu of customers) {
    if (!cu.active) continue;
    const add = (kind: AttentionKind, tone: Attention["tone"], title: string, detail: string) =>
      out.push({ kind, tone, title, detail, customerId: cu.id, customerName: cu.name });
    for (const a of cu.accounts) {
      const label = `${PLATFORM_LABEL[a.platform]} · ${a.name}`;
      const ageDays = a.lastSyncAt ? (now.getTime() - a.lastSyncAt.getTime()) / 86_400_000 : null;
      if (a.syncError) add("sync", "bad", "Veri alınamadı", `${label}: ${a.syncError}`);
      else if (ageDays === null) add("stale", "warn", "Hesaptan henüz veri çekilmedi", label);
      else if (ageDays >= STALE_DAYS) add("stale", "warn", `Veri ${Math.floor(ageDays)} gündür güncellenmedi`, label);
      // Veri güncel değilken "harcama yok" demek yanlış olur.
      else if (ageDays <= FRESH_DAYS && a.activeCampaigns > 0 && a.recentSpendMicros === 0)
        add("no-spend", "bad", "Son 3 gündür harcama yok", `${label}: ${a.activeCampaigns} etkin kampanya var. Ödeme yöntemi veya reklam onayı sorunu olabilir.`);
    }
    for (const l of cu.lines) {
      const now_ = l.current.costPerConversion, before = l.previous.costPerConversion;
      const cpa = change(now_, before);
      if (cpa !== null && cpa > CPA_ALERT)
        add("cpa", "warn", `Dönüşüm maliyeti ${formatPercent(cpa, 0)} arttı`,
          `${formatMicros(before, l.currency)} → ${formatMicros(now_, l.currency)} (${formatNumber(l.current.conversions, { digits: 1 })} dönüşüm, ${dayCount(range)} günlük dönem)`);
      else if (l.current.conversions === 0 && (l.previous.conversions ?? 0) > 0 && l.current.costMicros > 0)
        add("cpa", "warn", "Dönüşüm gelmiyor", `${formatMicros(l.current.costMicros, l.currency)} harcandı, dönüşüm yok. Önceki dönemde ${formatNumber(l.previous.conversions, { digits: 1 })} dönüşüm vardı.`);
      const pace = l.pace;
      const drift = pace ? ratio(pace.projectedMicros - (pace.lastMonthMicros ?? 0), pace.lastMonthMicros) : null;
      if (pace && drift !== null && pace.elapsedDays >= PACE_MIN_DAYS && Math.abs(drift) > PACE_ALERT)
        add("pace", "warn", `Aylık harcama geçen aydan ${formatPercent(Math.abs(drift), 0)} ${drift > 0 ? "yüksek" : "düşük"} gidiyor`,
          `Bu hızla ay sonu tahmini ${formatMicros(pace.projectedMicros, l.currency)}, geçen ay ${formatMicros(pace.lastMonthMicros, l.currency)}`);
    }
  }
  return out.sort((a, b) => Number(a.tone === "warn") - Number(b.tone === "warn"));
}

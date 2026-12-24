import "server-only";
import { and, asc, between, desc, eq, sql } from "drizzle-orm";
import type { DateRange } from "@/lib/contracts";
import { getDb, t } from "@/lib/db";
import type { Platform } from "@/lib/db/schema";

export type MapAccounts = {
  /** Haritaya giren hesapların kaynağı; hesap yoksa null. */
  source: "live" | "demo" | null;
  /** Gerçek hesap bulunduğu için dışarıda kalan demo hesap var mı? */
  excludedDemo: boolean;
  platforms: Platform[];
  /** Dönemde en çok harcanan önce. */
  currencies: string[];
};

/** Özet ile aynı kural: gerçek hesap varsa yalnızca onlar, yoksa demo. customerId null ise bütün müşteriler; yalnızca yönetici sayfası çağırır. */
export async function getMapAccounts(customerId: string | null, range: DateRange, platform: Platform | null): Promise<MapAccounts> {
  const db = await getDb();
  const { adAccounts: acc, dailyMetrics: dm } = t;
  const cost = sql<number>`coalesce(sum(${dm.costMicros}), 0)::float8`;
  const rows = await db.select({ platform: acc.platform, currency: acc.currency, source: acc.source, cost }).from(acc)
    .leftJoin(dm, and(eq(dm.adAccountId, acc.id), between(dm.date, range.from, range.to)))
    .where(customerId === null ? undefined : eq(acc.customerId, customerId))
    .groupBy(acc.id).orderBy(desc(cost), asc(acc.currency));
  const live = rows.filter((r) => r.source === "live");
  const used = live.length ? live : rows;
  const total = new Map<string, number>();
  for (const r of used) if (!platform || r.platform === platform) total.set(r.currency, (total.get(r.currency) ?? 0) + r.cost);
  return {
    source: used[0]?.source ?? null, excludedDemo: live.length > 0 && live.length < rows.length,
    platforms: [...new Set(used.map((r) => r.platform))].sort(),
    currencies: [...total].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c),
  };
}

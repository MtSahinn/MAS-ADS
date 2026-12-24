import "server-only";
import { isIP } from "node:net";
import { eq, lte, sql } from "drizzle-orm";
import { sha256 } from "@/lib/crypto";
import { getDb, t } from "@/lib/db";

export type RateRule = { limit: number; windowMinutes: number };
const rowKey = (scope: string, id: string) => `${scope}:${sha256(id).slice(0, 40)}`;

/** Denemeyi atomik olarak sayar. Pencere sabittir: engelliyken yapılan denemeler süreyi uzatmaz. */
export async function hitRateLimit(scope: string, id: string, rule: RateRule): Promise<{ allowed: boolean; count: number }> {
  const db = await getDb();
  const now = new Date();
  const nowSql = sql`${now.toISOString()}::timestamptz`;
  const r = t.rateLimits;
  const [row] = await db.insert(r)
    .values({ key: rowKey(scope, id), count: 1, resetAt: new Date(now.getTime() + rule.windowMinutes * 60_000) })
    .onConflictDoUpdate({
      target: r.key,
      set: {
        count: sql`case when ${r.resetAt} <= ${nowSql} then 1 else least(${r.count} + 1, 1000000) end`,
        resetAt: sql`case when ${r.resetAt} <= ${nowSql} then excluded.reset_at else ${r.resetAt} end`,
      },
    })
    .returning({ count: r.count });
  if (Math.random() < 0.01) await db.delete(r).where(lte(r.resetAt, now));
  const count = row!.count;
  return { allowed: count <= rule.limit, count };
}

/** Başarılı işlemi sayımdan düşer; yalnızca başarısız denemeler sınıra yaklaştırır. */
export async function refundRateLimit(scope: string, id: string): Promise<void> {
  const db = await getDb();
  await db.update(t.rateLimits).set({ count: sql`greatest(${t.rateLimits.count} - 1, 0)` }).where(eq(t.rateLimits.key, rowKey(scope, id)));
}

/**
 * İstemci IP'si, yalnızca ek bir sınır için. X-Forwarded-For'un soldaki değerlerini istemci uydurabilir;
 * bu yüzden sağdan, güvenilen vekil sunucunun eklediği değer alınır (TRUSTED_PROXY_HOPS, varsayılan 1).
 */
export function clientIp(forwardedFor: string | null, hops = Number(process.env.TRUSTED_PROXY_HOPS ?? 1)): string | null {
  if (!Number.isInteger(hops) || hops < 1) return null; // Önde proxy yoksa başlığı istemci yazar: güvenilmez.
  const ip = (forwardedFor ?? "").split(",").map((s) => s.trim()).at(-hops)?.replace(/^::ffff:(?=\d+\.)/i, "") ?? "";
  if (isIP(ip) === 4) return ip;
  if (isIP(ip) !== 6) return null;
  // IPv6'da bir abone /64 alır; tek tek adres saymak sınırı anlamsız kılar.
  const [head = "", tail] = ip.split("%")[0]!.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const full = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${full.slice(0, 4).map((h) => parseInt(h, 16).toString(16)).join(":")}::/64`;
}

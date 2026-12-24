import "server-only";
import { randomInt } from "node:crypto";
import { and, eq, lt } from "drizzle-orm";
import { getDb, t } from "@/lib/db";

/**
 * Veritabanında süreli kilit (birden çok sunucu kopyasında da geçerli). `rate_limits` tablosunu "lock:" önekiyle kullanır.
 * Süreç yarıda ölürse kilit süresi dolunca kendiliğinden açılır.
 */
export async function withLock<T>(name: string, leaseMs: number, run: () => Promise<T>): Promise<{ ran: true; value: T } | { ran: false }> {
  const db = await getDb();
  const key = `lock:${name}`;
  const owner = randomInt(1, 2 ** 31 - 1);
  const resetAt = new Date(Date.now() + leaseMs);
  const got = await db.insert(t.rateLimits).values({ key, count: owner, resetAt })
    .onConflictDoUpdate({ target: t.rateLimits.key, set: { count: owner, resetAt }, setWhere: lt(t.rateLimits.resetAt, new Date()) })
    .returning({ key: t.rateLimits.key });
  if (!got.length) return { ran: false };
  try {
    return { ran: true, value: await run() };
  } finally {
    await db.delete(t.rateLimits).where(and(eq(t.rateLimits.key, key), eq(t.rateLimits.count, owner)));
  }
}

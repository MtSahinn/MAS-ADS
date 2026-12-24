import "server-only";
import { eq } from "drizzle-orm";
import type { AuditEntry } from "@/lib/audit";
import { getDb, t } from "@/lib/db";
import { readDeviceValue } from "./device";
import { LOGIN_ID_PATTERN, normalizeLoginId } from "./login-id";
import { MAX_PASSWORD, verifyAgainstDummy, verifyPassword } from "./password";
import { hitRateLimit, refundRateLimit, type RateRule } from "./rate-limit";
import { accountUsable } from "./session-store";

export const LOGIN_RULES = {
  id: { limit: 10, windowMinutes: 15 },
  device: { limit: 10, windowMinutes: 15 },
  ip: { limit: 50, windowMinutes: 15 },
} satisfies Record<string, RateRule>;

export type LoginResult = (
  | { ok: true; user: typeof t.users.$inferSelect }
  | { ok: false; reason: "invalid" | "limited" }
) & {
  /** Yanıttan SONRA yazılmalı; önce yazılırsa yanıt süresi ID'nin var olduğunu belli eder. */
  auditEntry?: AuditEntry;
};

export async function authenticate(input: { loginId: string; password: string; ip: string | null; deviceValue?: string }): Promise<LoginResult> {
  const loginId = normalizeLoginId(input.loginId);
  const wellFormed = LOGIN_ID_PATTERN.test(loginId) && input.password.length > 0 && input.password.length <= MAX_PASSWORD;

  // Tanınan cihaz yalnızca kendi sayacına bağlıdır; diğerleri ID ve IP sayaçlarının ikisine de.
  const device = readDeviceValue(loginId, input.deviceValue);
  const buckets: [scope: string, id: string, rule: RateRule][] = device
    ? [["giris-cihaz", device, LOGIN_RULES.device]]
    : [["giris-id", loginId.slice(0, 64), LOGIN_RULES.id], ...(input.ip ? [["giris-ip", input.ip, LOGIN_RULES.ip] as [string, string, RateRule]] : [])];
  const hits = await Promise.all(buckets.map((b) => hitRateLimit(...b)));
  if (hits.some((h) => !h.allowed)) return { ok: false, reason: "limited" };

  if (!wellFormed) {
    await verifyAgainstDummy("x");
    return { ok: false, reason: "invalid" };
  }
  const db = await getDb();
  const [row] = await db.select({ user: t.users, customerActive: t.customers.active })
    .from(t.users).leftJoin(t.customers, eq(t.customers.id, t.users.customerId)).where(eq(t.users.loginId, loginId));
  const matches = row ? await verifyPassword(input.password, row.user.passwordHash) : await verifyAgainstDummy(input.password);
  if (!row) return { ok: false, reason: "invalid" };

  const entry = { userId: row.user.id, customerId: row.user.customerId, action: "auth.login" };
  if (!matches || !accountUsable(row.user, row.customerActive)) {
    return { ok: false, reason: "invalid", auditEntry: { ...entry, success: false } };
  }
  await Promise.all(buckets.map(([scope, id]) => refundRateLimit(scope, id)));
  await db.update(t.users).set({ lastLoginAt: new Date() }).where(eq(t.users.id, row.user.id));
  return { ok: true, user: row.user, auditEntry: entry };
}

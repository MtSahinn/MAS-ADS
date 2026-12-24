import "server-only";
import { and, eq, gt, lte, ne } from "drizzle-orm";
import type { SessionUser } from "@/lib/contracts";
import { randomToken, sha256 } from "@/lib/crypto";
import { getDb, t } from "@/lib/db";

export const SESSION_DAYS = 7;

/**
 * Next istek API'lerinden bağımsız oturum işlemleri. Çerez tarafı session.ts içindedir.
 * verifiedHash: az önce doğrulanan şifre özeti. Şifre bu arada değiştiyse oturum açılmaz (null); satır kilidi
 * sayesinde eşzamanlı bir sıfırlama ya bu oturumu da siler ya da burada görülür.
 */
export async function issueSession(userId: string, verifiedHash: string): Promise<{ token: string; expiresAt: Date } | null> {
  const db = await getDb();
  const now = new Date();
  await db.delete(t.sessions).where(and(eq(t.sessions.userId, userId), lte(t.sessions.expiresAt, now)));
  const token = randomToken();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 86_400_000);
  const opened = await db.transaction(async (tx) => {
    const [user] = await tx.select({ passwordHash: t.users.passwordHash }).from(t.users).where(eq(t.users.id, userId)).for("update");
    if (user?.passwordHash !== verifiedHash) return false;
    await tx.insert(t.sessions).values({ tokenHash: sha256(token), userId, expiresAt });
    return true;
  });
  return opened ? { token, expiresAt } : null;
}

export async function findSessionUser(token: string | undefined): Promise<SessionUser | null> {
  if (!token || token.length > 100) return null;
  const db = await getDb();
  const [row] = await db
    .select({ user: t.users, customerActive: t.customers.active })
    .from(t.sessions)
    .innerJoin(t.users, eq(t.users.id, t.sessions.userId))
    .leftJoin(t.customers, eq(t.customers.id, t.users.customerId))
    .where(and(eq(t.sessions.tokenHash, sha256(token)), gt(t.sessions.expiresAt, new Date())));
  if (!row || !accountUsable(row.user, row.customerActive)) return null;
  const { id, loginId, name, email, role, customerId, mustChangePassword } = row.user;
  return { id, loginId, name, email, role, customerId, mustChangePassword };
}

/** Müşteri kullanıcısı ancak kendisi ve bağlı olduğu müşteri etkinse giriş yapabilir. */
export function accountUsable(
  user: Pick<typeof t.users.$inferSelect, "active" | "role" | "customerId">,
  customerActive: boolean | null,
): boolean {
  if (!user.active) return false;
  return user.role === "admin" || (user.customerId !== null && customerActive === true);
}

export async function deleteSession(token: string): Promise<void> {
  const db = await getDb();
  await db.delete(t.sessions).where(eq(t.sessions.tokenHash, sha256(token)));
}

/** Kullanıcının tüm oturumlarını kapatır; exceptToken verilirse o oturum kalır. */
export async function revokeUserSessions(userId: string, exceptToken?: string): Promise<void> {
  const db = await getDb();
  await db.delete(t.sessions).where(and(
    eq(t.sessions.userId, userId),
    exceptToken ? ne(t.sessions.tokenHash, sha256(exceptToken)) : undefined,
  ));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);

export function canAccessCustomer(user: SessionUser, customerId: string): boolean {
  if (!isUuid(customerId)) return false;
  return user.role === "admin" || (user.role === "client" && user.customerId === customerId.toLowerCase());
}

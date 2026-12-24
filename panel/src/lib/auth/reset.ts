import "server-only";
import { and, asc, eq, gt, isNull, lte, sql } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { randomToken, sha256 } from "@/lib/crypto";
import { getDb, t } from "@/lib/db";
import { APP_URL } from "@/lib/env";
import { sendMail } from "@/lib/mail";
import { passwordChangedMail, passwordResetMail, welcomeMail } from "@/lib/mail/templates";
import { LOGIN_ID_PATTERN, normalizeLoginId } from "./login-id";
import { hashPassword, passwordProblem, verifyPassword } from "./password";
import { hitRateLimit, type RateRule } from "./rate-limit";
import { accountUsable } from "./session-store";

export const RESET_MINUTES = 30;
/** Hoş geldiniz mailindeki ilk şifre belirleme bağlantısı daha uzun geçerlidir. */
export const WELCOME_HOURS = 48;
export const RESET_RULES = {
  target: { limit: 5, windowMinutes: 60 },
  ip: { limit: 20, windowMinutes: 60 },
  consumeIp: { limit: 30, windowMinutes: 15 },
  change: { limit: 10, windowMinutes: 15 },
} satisfies Record<string, RateRule>;

const invalidLink = "Bağlantı geçersiz, kullanılmış veya süresi dolmuş.";

/**
 * Yeni token üretir. Önceki geçerli bağlantılar da çalışmaya devam eder: yoksa ID'yi bilen herkes sıfırlama isteyerek
 * müşterinin bağlantısını iptal edebilirdi. Biri kullanılınca hepsi silinir. Ham token yalnızca mail bağlantısına girer.
 */
export async function issueResetToken(userId: string, ttlMinutes = RESET_MINUTES): Promise<string> {
  const db = await getDb();
  const token = randomToken();
  await db.delete(t.passwordResets).where(and(eq(t.passwordResets.userId, userId), lte(t.passwordResets.expiresAt, new Date())));
  await db.insert(t.passwordResets).values({ tokenHash: sha256(token), userId, expiresAt: new Date(Date.now() + ttlMinutes * 60_000) });
  return token;
}

// Adres yalnızca yapılandırmadaki APP_URL'den kurulur; istekteki Host başlığı kullanılmaz.
const resetLink = (token: string) => `${APP_URL()}/sifre-sifirla/yeni?token=${encodeURIComponent(token)}`;

/** Giriş ID'si veya e-posta ile sıfırlama. Yanıttan sonra (after) çağrılır; sonuç kullanıcıya bildirilmez. */
export async function requestPasswordReset(identifier: string, ip: string | null): Promise<void> {
  const raw = identifier.trim().slice(0, 254);
  const isEmail = raw.includes("@");
  const key = isEmail ? raw.toLowerCase() : normalizeLoginId(raw);
  if (!isEmail && !LOGIN_ID_PATTERN.test(key)) return;
  if (ip && !(await hitRateLimit("sifirla-ip", ip, RESET_RULES.ip)).allowed) return;
  if (!(await hitRateLimit("sifirla-hedef", key, RESET_RULES.target)).allowed) return;

  const db = await getDb();
  const rows = await db.select({ user: t.users, customerActive: t.customers.active })
    .from(t.users).leftJoin(t.customers, eq(t.customers.id, t.users.customerId))
    .where(isEmail ? eq(sql`lower(${t.users.email})`, key) : eq(t.users.loginId, key))
    .orderBy(asc(t.users.loginId));
  const users = rows.filter((r) => accountUsable(r.user, r.customerActive)).map((r) => r.user);
  if (users.length) await mailResetLinks(users);
}

type MailUser = Pick<typeof t.users.$inferSelect, "id" | "loginId" | "email" | "customerId">;

/** Aynı e-postadaki kullanıcılara tek mailde, her ID için ayrı bağlantı gönderir. Gönderilemezse hata fırlatır. */
export async function mailResetLinks(users: MailUser[], requestedBy?: string): Promise<void> {
  const items = [];
  for (const u of users) items.push({ loginId: u.loginId, link: resetLink(await issueResetToken(u.id)) });
  let success = false;
  try {
    await sendMail({ to: users[0]!.email, ...passwordResetMail(items, RESET_MINUTES) });
    success = true;
  } finally {
    for (const u of users) await audit({ userId: requestedBy ?? u.id, customerId: u.customerId, action: "auth.reset_mail", target: u.loginId, success });
  }
}

export async function mailWelcome(user: MailUser & { name: string }): Promise<void> {
  const link = resetLink(await issueResetToken(user.id, WELCOME_HOURS * 60));
  await sendMail({ to: user.email, ...welcomeMail({ name: user.name, loginId: user.loginId, link, loginUrl: `${APP_URL()}/giris`, hours: WELCOME_HOURS }) });
}

/** Tokenı TÜKETMEDEN denetler: mail tarayıcıları bağlantıyı önceden açabilir. */
export async function findResetUser(token: string) {
  if (!token || token.length > 100) return null;
  const db = await getDb();
  const [row] = await db.select({ user: t.users, customerActive: t.customers.active }).from(t.passwordResets)
    .innerJoin(t.users, eq(t.users.id, t.passwordResets.userId))
    .leftJoin(t.customers, eq(t.customers.id, t.users.customerId))
    .where(and(eq(t.passwordResets.tokenHash, sha256(token)), isNull(t.passwordResets.usedAt), gt(t.passwordResets.expiresAt, new Date())));
  return row && accountUsable(row.user, row.customerActive) ? row.user : null;
}

export type PasswordResult = { ok: true; user: typeof t.users.$inferSelect } | { ok: false; error: string; linkInvalid?: boolean };

export async function resetPasswordWithToken(token: string, password: string): Promise<PasswordResult> {
  const user = await findResetUser(token);
  if (!user) return { ok: false, error: invalidLink, linkInvalid: true };
  const problem = passwordProblem(password, user.loginId);
  if (problem) return { ok: false, error: problem };
  const passwordHash = await hashPassword(password);
  const db = await getDb();
  const done = await db.transaction(async (tx) => {
    // Aynı kullanıcının iki ayrı bağlantısı aynı anda kullanılırsa sıraya girsin; ikincisi silinmiş tokenı bulamaz.
    await tx.select({ id: t.users.id }).from(t.users).where(eq(t.users.id, user.id)).for("update");
    // Tek kullanım burada garanti edilir: eşzamanlı isteklerden yalnızca biri satırı günceller.
    const [claimed] = await tx.update(t.passwordResets).set({ usedAt: new Date() })
      .where(and(eq(t.passwordResets.tokenHash, sha256(token)), isNull(t.passwordResets.usedAt), gt(t.passwordResets.expiresAt, new Date())))
      .returning({ userId: t.passwordResets.userId });
    if (!claimed) return false;
    await tx.update(t.users).set({ passwordHash, mustChangePassword: false }).where(eq(t.users.id, claimed.userId));
    await tx.delete(t.sessions).where(eq(t.sessions.userId, claimed.userId));
    await tx.delete(t.passwordResets).where(eq(t.passwordResets.userId, claimed.userId));
    return true;
  });
  if (!done) return { ok: false, error: invalidLink, linkInvalid: true };
  await audit({ userId: user.id, customerId: user.customerId, action: "auth.password_reset" });
  return { ok: true, user };
}

/** Mevcut şifreyle değiştirme. Tüm oturumları kapatır; çağıran bu tarayıcıya yeni oturum açar. */
export async function changePassword(userId: string, current: string, next: string): Promise<PasswordResult> {
  if (!(await hitRateLimit("sifre-degistir", userId, RESET_RULES.change)).allowed) {
    return { ok: false, error: "Çok fazla deneme yapıldı. 15 dakika sonra tekrar deneyin." };
  }
  const db = await getDb();
  const [user] = await db.select().from(t.users).where(eq(t.users.id, userId));
  if (!user || !(await verifyPassword(current, user.passwordHash))) return { ok: false, error: "Mevcut şifre yanlış." };
  const problem = passwordProblem(next, user.loginId) ?? (next === current ? "Yeni şifre mevcut şifreden farklı olmalı." : null);
  if (problem) return { ok: false, error: problem };
  const passwordHash = await hashPassword(next);
  const done = await db.transaction(async (tx) => {
    // Bu arada şifre başka bir yoldan değiştiyse üzerine yazma.
    const updated = await tx.update(t.users).set({ passwordHash, mustChangePassword: false })
      .where(and(eq(t.users.id, userId), eq(t.users.passwordHash, user.passwordHash))).returning({ id: t.users.id });
    if (!updated.length) return false;
    await tx.delete(t.sessions).where(eq(t.sessions.userId, userId));
    await tx.delete(t.passwordResets).where(eq(t.passwordResets.userId, userId));
    return true;
  });
  if (!done) return { ok: false, error: "Şifreniz az önce değişti. Yeniden giriş yapın." };
  await audit({ userId, customerId: user.customerId, action: "auth.password_change" });
  return { ok: true, user: { ...user, passwordHash } };
}

/** Bilgilendirme maili; gönderilemezse işlemi bozmaz. */
export async function notifyPasswordChanged(user: Pick<MailUser, "email" | "loginId">): Promise<void> {
  try {
    await sendMail({ to: user.email, ...passwordChangedMail({ loginId: user.loginId, resetUrl: `${APP_URL()}/sifre-sifirla` }) });
  } catch (e) {
    logMailError(e);
  }
}

/** Adres veya içerik yazmadan yalnızca hata türünü kaydeder. */
export function logMailError(e: unknown): void {
  console.error("E-posta gönderilemedi:", (e as { code?: string })?.code ?? (e instanceof Error ? e.name : "bilinmeyen hata"));
}

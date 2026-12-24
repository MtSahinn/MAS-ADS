import "server-only";
import { and, asc, desc, eq, inArray, like, sql } from "drizzle-orm";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { getDb, t } from "@/lib/db";
import { LOGIN_ID_PATTERN, LOGIN_ID_RULE, nextLoginId, normalizeLoginId } from "./login-id";
import { parseMoneyToMicros } from "./money";
import { generateTempPassword, hashPassword } from "./password";

export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email("Geçerli bir e-posta adresi girin."));

export const customerSchema = z.object({
  name: z.string().trim().min(2, "Müşteri adı en az 2 karakter olmalı.").max(120, "Müşteri adı en fazla 120 karakter olabilir."),
  email: emailSchema,
  canManage: z.boolean(),
  maxDailyBudget: z.string().max(40).transform((v, ctx) => {
    if (!v.trim()) return null;
    const micros = parseMoneyToMicros(v);
    if (micros === null || micros <= 0) {
      ctx.addIssue({ code: "custom", message: "Sıfırdan büyük bir tutar girin. Örnek: 1.500 veya 1500,50" });
      return z.NEVER;
    }
    return micros;
  }),
  budgetCurrency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Üç harfli para birimi kodu girin. Örnek: TRY, EUR").default("TRY"),
});
export const newCustomerSchema = customerSchema.extend({
  loginId: z.string().transform(normalizeLoginId).pipe(z.string().regex(LOGIN_ID_PATTERN, `Geçersiz ID. ${LOGIN_ID_RULE}`)),
});
export type CustomerInput = z.output<typeof customerSchema>;
export type NewCustomerInput = z.output<typeof newCustomerSchema>;

export async function suggestLoginId(): Promise<string> {
  const db = await getDb();
  const rows = await db.select({ loginId: t.users.loginId }).from(t.users).where(like(t.users.loginId, "MUS-%"));
  return nextLoginId(rows.map((r) => r.loginId));
}

class LoginIdTaken extends Error {}

export async function createCustomer(actorId: string, input: NewCustomerInput) {
  const db = await getDb();
  const password = generateTempPassword();
  const passwordHash = await hashPassword(password);
  try {
    const { customer, user } = await db.transaction(async (tx) => {
      const [customer] = await tx.insert(t.customers).values({
        name: input.name, contactEmail: input.email, canManage: input.canManage, maxDailyBudgetMicros: input.maxDailyBudget, maxDailyBudgetCurrency: input.budgetCurrency,
      }).returning();
      const [user] = await tx.insert(t.users).values({
        loginId: input.loginId, email: input.email, name: input.name, role: "client", customerId: customer!.id, passwordHash, mustChangePassword: true,
      }).onConflictDoNothing({ target: t.users.loginId }).returning();
      if (!user) throw new LoginIdTaken();
      return { customer: customer!, user };
    });
    await audit({ userId: actorId, customerId: customer.id, action: "customer.create", target: user.loginId, details: { canManage: input.canManage, maxDailyBudgetMicros: input.maxDailyBudget, maxDailyBudgetCurrency: input.budgetCurrency } });
    return { ok: true as const, customer, user, password };
  } catch (e) {
    if (e instanceof LoginIdTaken) return { ok: false as const, error: "Bu ID kullanılıyor. Başka bir ID girin." };
    throw e;
  }
}

/** Müşterinin giriş hesabı: en eski müşteri kullanıcısı. */
export async function getCustomerLogin(customerId: string) {
  const db = await getDb();
  const [user] = await db.select().from(t.users).where(and(eq(t.users.customerId, customerId), eq(t.users.role, "client"))).orderBy(asc(t.users.createdAt), asc(t.users.loginId)).limit(1);
  return user ?? null;
}

export async function getCustomer(customerId: string) {
  const db = await getDb();
  const [customer] = await db.select().from(t.customers).where(eq(t.customers.id, customerId));
  return customer ?? null;
}

export async function updateCustomer(actorId: string, customerId: string, input: CustomerInput): Promise<boolean> {
  const before = await getCustomer(customerId);
  if (!before) return false;
  const login = await getCustomerLogin(customerId);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.update(t.customers).set({
      name: input.name, contactEmail: input.email, canManage: input.canManage, maxDailyBudgetMicros: input.maxDailyBudget, maxDailyBudgetCurrency: input.budgetCurrency,
    }).where(eq(t.customers.id, customerId));
    if (login) {
      await tx.update(t.users).set({ name: input.name, email: input.email }).where(eq(t.users.id, login.id));
      // Eski adrese gitmiş sıfırlama bağlantısı artık çalışmamalı.
      if (login.email.toLowerCase() !== input.email) await tx.delete(t.passwordResets).where(eq(t.passwordResets.userId, login.id));
    }
  });
  const changed = [
    before.name !== input.name && "name", before.contactEmail !== input.email && "email",
    before.canManage !== input.canManage && "canManage", before.maxDailyBudgetMicros !== input.maxDailyBudget && "maxDailyBudgetMicros",
    before.maxDailyBudgetCurrency !== input.budgetCurrency && "maxDailyBudgetCurrency",
  ].filter(Boolean);
  await audit({ userId: actorId, customerId, action: "customer.update", target: login?.loginId, details: { changed, canManage: input.canManage, maxDailyBudgetMicros: input.maxDailyBudget, maxDailyBudgetCurrency: input.budgetCurrency } });
  return true;
}

/** Pasife almak müşterinin tüm oturumlarını ve bekleyen sıfırlama bağlantılarını hemen kapatır. */
export async function setCustomerActive(actorId: string, customerId: string, active: boolean): Promise<boolean> {
  const db = await getDb();
  const found = await db.transaction(async (tx) => {
    const [c] = await tx.update(t.customers).set({ active }).where(eq(t.customers.id, customerId)).returning({ id: t.customers.id });
    if (!c) return false;
    if (!active) {
      const ids = tx.select({ id: t.users.id }).from(t.users).where(eq(t.users.customerId, customerId));
      await tx.delete(t.sessions).where(inArray(t.sessions.userId, ids));
      await tx.delete(t.passwordResets).where(inArray(t.passwordResets.userId, ids));
    }
    return true;
  });
  if (found) await audit({ userId: actorId, customerId, action: active ? "customer.activate" : "customer.deactivate" });
  return found;
}

/** Yeni geçici şifre üretir, eski şifreyi ve oturumları geçersiz kılar. Şifre yalnızca dönüş değerindedir. */
export async function resetCustomerPassword(actorId: string, customerId: string): Promise<{ loginId: string; password: string } | null> {
  const login = await getCustomerLogin(customerId);
  if (!login) return null;
  const password = generateTempPassword();
  const passwordHash = await hashPassword(password);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.update(t.users).set({ passwordHash, mustChangePassword: true }).where(eq(t.users.id, login.id));
    await tx.delete(t.sessions).where(eq(t.sessions.userId, login.id));
    await tx.delete(t.passwordResets).where(eq(t.passwordResets.userId, login.id));
  });
  await audit({ userId: actorId, customerId, action: "customer.password_reset", target: login.loginId });
  return { loginId: login.loginId, password };
}

/** Aramada büyük/küçük harf ve Türkçe karakter farkı gözetilmez: "sisli" → "Şişli". */
export const fold = (s: string) => s.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i");

export type CustomerStatus = "hepsi" | "aktif" | "pasif";
export async function listCustomers(q = "", status: CustomerStatus = "hepsi") {
  const db = await getDb();
  const [customers, logins, accounts] = await Promise.all([
    db.select().from(t.customers),
    db.select({ customerId: t.users.customerId, loginId: t.users.loginId, lastLoginAt: t.users.lastLoginAt }).from(t.users).where(eq(t.users.role, "client")).orderBy(asc(t.users.createdAt), asc(t.users.loginId)),
    db.select({ customerId: t.adAccounts.customerId, n: sql<number>`count(*)::int` }).from(t.adAccounts).groupBy(t.adAccounts.customerId),
  ]);
  const needle = fold(q.trim());
  return customers
    .map((c) => {
      const login = logins.find((l) => l.customerId === c.id);
      return { ...c, loginId: login?.loginId ?? null, lastLoginAt: login?.lastLoginAt ?? null, accountCount: accounts.find((a) => a.customerId === c.id)?.n ?? 0 };
    })
    .filter((c) => (status === "hepsi" || c.active === (status === "aktif")) && fold(`${c.name} ${c.contactEmail} ${c.loginId ?? ""}`).includes(needle))
    .sort((a, b) => a.name.localeCompare(b.name, "tr"));
}

export async function customerAdAccounts(customerId: string) {
  const db = await getDb();
  return db.select({
    id: t.adAccounts.id, platform: t.adAccounts.platform, externalId: t.adAccounts.externalId, name: t.adAccounts.name, currency: t.adAccounts.currency,
    source: t.adAccounts.source, lastSyncAt: t.adAccounts.lastSyncAt, lastSyncError: t.adAccounts.lastSyncError,
  }).from(t.adAccounts).where(eq(t.adAccounts.customerId, customerId)).orderBy(asc(t.adAccounts.platform), asc(t.adAccounts.name));
}

export async function customerAudit(customerId: string, limit = 20) {
  const db = await getDb();
  return db.select({
    id: t.auditLog.id, at: t.auditLog.at, action: t.auditLog.action, target: t.auditLog.target, details: t.auditLog.details, success: t.auditLog.success, by: t.users.loginId,
  }).from(t.auditLog).leftJoin(t.users, eq(t.users.id, t.auditLog.userId)).where(eq(t.auditLog.customerId, customerId)).orderBy(desc(t.auditLog.at)).limit(limit);
}

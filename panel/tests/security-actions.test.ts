/** Bağımsız inceleme: server action'lar doğrudan çağrılabilen HTTP uçlarıdır. Oturum katmanı gerçek, yalnızca Next istek API'leri taklit. */
import { asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { t, type Db } from "@/lib/db";
import { freshDb, makeCustomer } from "./helpers/db";

const web = vi.hoisted(() => ({ jar: new Map<string, string>(), jobs: [] as Promise<unknown>[], afterVerify: null as null | (() => Promise<void>) }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (k: string) => (web.jar.has(k) ? { value: web.jar.get(k)! } : undefined), set: (k: string, v: string) => void web.jar.set(k, v) }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); }, notFound: () => { throw new Error("NOT_FOUND"); },
}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/server", () => ({ after: (f: () => unknown) => void web.jobs.push(Promise.resolve().then(f)) }));
vi.mock("@/lib/mail", () => ({ sendMail: async () => {} }));
// Şifre doğrulandıktan sonra, oturum açılmadan önce araya iş sokabilmek için.
vi.mock("@/lib/auth/login", async (original) => {
  const real = await original<typeof import("@/lib/auth/login")>();
  return { ...real, authenticate: async (...a: Parameters<typeof real.authenticate>) => { const r = await real.authenticate(...a); await web.afterVerify?.(); return r; } };
});

import * as connectionActions from "@/app/admin/baglantilar/actions";
import * as customerActions from "@/app/admin/musteriler/actions";
import { loginAction } from "@/app/giris/actions";
import { setCampaignBudgetAction, setCampaignStatusAction, syncAccountAction } from "@/app/panel/actions";
import { hashPassword } from "@/lib/auth/password";
import { issueResetToken, resetPasswordWithToken } from "@/lib/auth/reset";
import { findSessionUser } from "@/lib/auth/session-store";
import { openSession } from "./helpers/session";

const PASSWORD = "dogru-sifre-2026";
let hash: string;
let db: Db;
let seq = 0;

beforeEach(async () => {
  web.jar.clear(); web.jobs.length = 0; web.afterVerify = null;
  vi.stubEnv("ENCRYPTION_KEY", Buffer.alloc(32, 3).toString("base64"));
  vi.stubEnv("LIVE_WRITES_ENABLED", "false");
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("beklenmeyen dış istek"); }));
  hash ??= await hashPassword(PASSWORD);
  db = await freshDb();
});

async function tenant(customer: Partial<typeof t.customers.$inferInsert> = {}, user: Partial<typeof t.users.$inferInsert> = {}) {
  const c = await makeCustomer(db, { canManage: true, maxDailyBudgetMicros: 500_000_000, ...customer });
  const [u] = await db.insert(t.users).values({ loginId: `SEC-${++seq}`, email: `s${seq}@example.com`, name: "S", role: "client", customerId: c.id, passwordHash: hash, mustChangePassword: false, ...user }).returning();
  const [a] = await db.insert(t.adAccounts).values({ customerId: c.id, platform: "google", externalId: `demo-${++seq}`, name: "H", currency: "TRY", source: "demo" }).returning();
  const [k] = await db.insert(t.campaigns).values({ adAccountId: a!.id, externalId: `k${++seq}`, name: "K", status: "active", dailyBudgetMicros: 100_000_000 }).returning();
  return { customer: c, user: u!, account: a!, campaign: k! };
}
const signIn = async (userId: string) => void web.jar.set("oturum", (await openSession(userId)).token);
const campaign = async (id: string) => (await db.select().from(t.campaigns).where(eq(t.campaigns.id, id)))[0]!;
const form = (o: Record<string, string> = {}) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };

describe("yönetici işlemleri", () => {
  // Dosyaya eklenen her yeni işlem kendiliğinden bu denetime girer.
  const all = Object.entries({ ...customerActions, ...connectionActions }).filter(([, f]) => typeof f === "function") as [string, (...a: unknown[]) => Promise<unknown>][];
  const argsFor = (name: string, id: string): unknown[] =>
    name === "setActiveAction" ? [id, false, {}] : name === "updateCustomerAction" ? [id, {}, form({ name: "Ele geçirildi", email: "x@example.com" })]
      : name === "resetPasswordAction" || name === "sendResetMailAction" ? [id, {}] : [{}, form({ id, customerId: id })];

  test("oturumsuz, müşteri ve şifresi geçici yönetici hiçbirini çalıştıramaz", async () => {
    expect(all.length).toBeGreaterThanOrEqual(11);
    const victim = await tenant(), attacker = await tenant(), tempAdmin = await tenant({}, { role: "admin", customerId: null, mustChangePassword: true });
    const state = async () => JSON.stringify([await db.select().from(t.customers).orderBy(asc(t.customers.id)), await db.select().from(t.users).orderBy(asc(t.users.id)), await db.select().from(t.adAccounts).orderBy(asc(t.adAccounts.id)), await db.select().from(t.passwordResets)]);
    const before = await state();
    for (const [who, expected] of [[null, "REDIRECT /giris"], [attacker, "NOT_FOUND"], [tempAdmin, "REDIRECT /sifre-degistir"]] as const) {
      web.jar.clear();
      if (who) await signIn(who.user.id);
      for (const [name, run] of all) {
        for (const id of [victim.customer.id, victim.account.id]) await expect(run(...argsFor(name, id)), name).rejects.toThrow(expected);
      }
      await expect(syncAccountAction(victim.account.id)).rejects.toThrow(expected);
    }
    expect(await state()).toBe(before);
  });
});

describe("panel işlemleri", () => {
  test("başka müşterinin kampanyası değişmez; geçici şifreli ve pasif kullanıcı çalıştıramaz", async () => {
    const mine = await tenant(), other = await tenant();
    await signIn(mine.user.id);
    expect(await setCampaignStatusAction(other.campaign.id, "paused")).toEqual({ ok: false, error: "Kampanya bulunamadı." });
    expect((await setCampaignBudgetAction(other.campaign.id, 1_000_000)).ok).toBe(false);
    expect(await campaign(other.campaign.id)).toEqual(other.campaign);

    await db.update(t.users).set({ mustChangePassword: true }).where(eq(t.users.id, mine.user.id));
    await expect(setCampaignStatusAction(mine.campaign.id, "paused")).rejects.toThrow("REDIRECT /sifre-degistir");
    await db.update(t.users).set({ mustChangePassword: false }).where(eq(t.users.id, mine.user.id));
    await db.update(t.customers).set({ active: false }).where(eq(t.customers.id, mine.customer.id));
    await expect(setCampaignStatusAction(mine.campaign.id, "paused")).rejects.toThrow("REDIRECT /giris");
    expect((await campaign(mine.campaign.id)).status).toBe("active");
  });

  test("oturum sürerken geri alınan yetki ve düşürülen tavan hemen geçerlidir", async () => {
    const x = await tenant();
    await signIn(x.user.id);
    expect(await setCampaignBudgetAction(x.campaign.id, 400_000_000)).toEqual({ ok: true });
    await db.update(t.customers).set({ maxDailyBudgetMicros: 300_000_000 }).where(eq(t.customers.id, x.customer.id));
    expect((await setCampaignBudgetAction(x.campaign.id, 300_000_001)).ok).toBe(false);
    await db.update(t.customers).set({ canManage: false }).where(eq(t.customers.id, x.customer.id));
    expect((await setCampaignStatusAction(x.campaign.id, "paused")).ok).toBe(false);
    expect(await campaign(x.campaign.id)).toMatchObject({ status: "active", dailyBudgetMicros: 400_000_000 });
  });

  test("beklenmeyen türdeki argümanlar kampanyayı değiştirmez", async () => {
    const x = await tenant();
    await signIn(x.user.id);
    const budget = setCampaignBudgetAction as (id: unknown, v: unknown) => Promise<{ ok: boolean }>;
    const status = setCampaignStatusAction as (id: unknown, v: unknown) => Promise<{ ok: boolean }>;
    for (const v of ["5000000", [5_000_000], { valueOf: () => 5 }, true, null, undefined, NaN, Infinity, -1, 0, 1.5, 1e300, BigInt(5)]) expect((await budget(x.campaign.id, v)).ok).toBe(false);
    for (const id of [[x.campaign.id], { id: x.campaign.id }, null, 7, `${x.campaign.id}' or 1=1`]) expect((await status(id, "paused")).ok).toBe(false);
    for (const v of ["removed", ["paused"], null, "ACTIVE"]) expect((await status(x.campaign.id, v)).ok).toBe(false);
    expect(await campaign(x.campaign.id)).toEqual(x.campaign);
  });

  test("müşteriye dönen hata metni sunucu ayarlarının adını içermez", async () => {
    vi.stubEnv("LIVE_WRITES_ENABLED", "true");
    const x = await tenant();
    const [cred] = await db.insert(t.platformCredentials).values({ platform: "google", label: "G", encryptedPayload: "v1.bozuk.bozuk.bozuk" }).returning();
    await db.update(t.adAccounts).set({ source: "live", externalId: "123", credentialId: cred!.id }).where(eq(t.adAccounts.id, x.account.id));
    await signIn(x.user.id);
    const r = await setCampaignStatusAction(x.campaign.id, "paused");
    expect(r.ok).toBe(false);
    expect(r).not.toEqual(expect.objectContaining({ error: expect.stringMatching(/[A-Z]+_(KEY|ID|SECRET)/) }));
  });
});

describe("giriş", () => {
  test("başarılı giriş oturum açar", async () => {
    const x = await tenant();
    await expect(loginAction({}, form({ loginId: x.user.loginId, password: PASSWORD }))).rejects.toThrow("REDIRECT /panel");
    expect(await findSessionUser(web.jar.get("oturum"))).toMatchObject({ id: x.user.id });
  });

  test("şifre sıfırlanırken doğrulanmış olan eski şifre yeni oturum bırakmaz", async () => {
    const x = await tenant();
    const token = await issueResetToken(x.user.id);
    web.afterVerify = async () => { expect((await resetPasswordWithToken(token, "yepyeni-sifre-42")).ok).toBe(true); };
    await loginAction({}, form({ loginId: x.user.loginId, password: PASSWORD })).catch(() => {});
    expect(await findSessionUser(web.jar.get("oturum"))).toBeNull();
  });
});

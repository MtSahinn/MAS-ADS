import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { deviceCookieName, makeDeviceValue, readDeviceValue } from "@/lib/auth/device";
import { authenticate, LOGIN_RULES } from "@/lib/auth/login";
import { nextLoginId, normalizeLoginId } from "@/lib/auth/login-id";
import { parseMoneyToMicros } from "@/lib/auth/money";
import { generateTempPassword, hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { clientIp, hitRateLimit, refundRateLimit } from "@/lib/auth/rate-limit";
import { createSession, destroySession, requireAdmin, requireCustomerAccess, requireUser, requireUserForPasswordChange } from "@/lib/auth/session";
import { canAccessCustomer, findSessionUser, revokeUserSessions } from "@/lib/auth/session-store";
import { openSession } from "./helpers/session";
import { sha256 } from "@/lib/crypto";
import { t, type Db } from "@/lib/db";
import { freshDb, makeCustomer } from "./helpers/db";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (jar.get(n) ? { name: n, value: jar.get(n) } : undefined),
    set: (n: string, v: string) => void jar.set(n, v),
  }),
  headers: async () => new Headers(),
}));

const PASSWORD = "dogru-sifre-123";
let db: Db;
let hash: string;
let n = 0;
async function makeUser(over: Partial<typeof t.users.$inferInsert> = {}) {
  const customerId = over.role === "admin" ? null : over.customerId ?? (await makeCustomer(db)).id;
  const [u] = await db.insert(t.users).values({ loginId: `KUL-${++n}`, email: `k${n}@example.com`, name: "Kullanıcı", role: "client", passwordHash: hash, mustChangePassword: false, ...over, customerId }).returning();
  return u!;
}
const digest = (p: Promise<unknown>) => p.then(() => "ok", (e: { digest?: string }) => e.digest ?? String(e));

beforeAll(async () => {
  process.env.ENCRYPTION_KEY = randomBytes(32).toString("base64");
  db = await freshDb();
  hash = await hashPassword(PASSWORD);
});
beforeEach(() => jar.clear());

describe("şifre", () => {
  test("doğrular, yanlışı ve bozuk özeti reddeder, her seferinde farklı tuz kullanır", async () => {
    expect(await verifyPassword(PASSWORD, hash)).toBe(true);
    expect(await verifyPassword(`${PASSWORD}x`, hash)).toBe(false);
    expect(await verifyPassword(PASSWORD, "bozuk")).toBe(false);
    expect(await verifyPassword(PASSWORD, "scrypt$3$8$1$AAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAA")).toBe(false);
    expect(await hashPassword(PASSWORD)).not.toBe(hash);
    expect(hash).not.toContain(PASSWORD);
  });
  test("kurallar ve geçici şifre", () => {
    expect(passwordProblem("kisa12345")).toMatch(/10 karakter/);
    expect(passwordProblem("aaaaaaaaaaaa")).toMatch(/basit/);
    expect(passwordProblem("mus-1001-abc", "MUS-1001")).toMatch(/ID/);
    const p = generateTempPassword();
    expect(p).toMatch(/^([a-z2-9]{4}-){3}[a-z2-9]{4}$/);
    expect(generateTempPassword()).not.toBe(p);
  });
});

test("giriş ID'si Türkçe i/ı/İ ile de aynı sonuca varır", () => {
  for (const v of ["klinik-1", " KLİNİK-1 ", "klınık-1", "Klinik-1"]) expect(normalizeLoginId(v)).toBe("KLINIK-1");
  expect(nextLoginId([])).toBe("MUS-1001");
  expect(nextLoginId(["MUS-1002", "MUS-1009", "ADMIN", "MUS-X"])).toBe("MUS-1010");
});

test("bütçe metni mikro birime çevrilir", () => {
  expect(parseMoneyToMicros("1.500")).toBe(1_500_000_000);
  expect(parseMoneyToMicros("1.500,5")).toBe(1_500_500_000);
  expect(parseMoneyToMicros("1500.50 ₺")).toBe(1_500_500_000);
  for (const bad of ["", "-5", "abc", "1,234.5", "0.500", "1e5"]) expect(parseMoneyToMicros(bad)).toBeNull();
});

describe("oturum", () => {
  test("yalnızca özet saklanır; silinen ve süresi dolan oturum geçersizdir", async () => {
    const u = await makeUser();
    const { token } = await openSession(u.id);
    expect((await findSessionUser(token))?.id).toBe(u.id);
    expect(await findSessionUser(token)).not.toHaveProperty("passwordHash");
    const rows = await db.select().from(t.sessions).where(eq(t.sessions.userId, u.id));
    expect(rows.map((r) => r.tokenHash)).toEqual([sha256(token)]);
    expect(await findSessionUser(sha256(token))).toBeNull();
    await db.update(t.sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(t.sessions.userId, u.id));
    expect(await findSessionUser(token)).toBeNull();
  });
  test("tümünü kapatma, istenen oturumu bırakabilir", async () => {
    const u = await makeUser();
    const [a, b] = [await openSession(u.id), await openSession(u.id)];
    await revokeUserSessions(u.id, b.token);
    expect(await findSessionUser(a.token)).toBeNull();
    expect(await findSessionUser(b.token)).not.toBeNull();
    await revokeUserSessions(u.id);
    expect(await findSessionUser(b.token)).toBeNull();
  });
  test("pasif kullanıcı veya pasif müşteri açık oturumla da giremez", async () => {
    const u = await makeUser();
    const { token } = await openSession(u.id);
    await db.update(t.customers).set({ active: false }).where(eq(t.customers.id, u.customerId!));
    expect(await findSessionUser(token)).toBeNull();
    await db.update(t.customers).set({ active: true }).where(eq(t.customers.id, u.customerId!));
    expect(await findSessionUser(token)).not.toBeNull();
    await db.update(t.users).set({ active: false }).where(eq(t.users.id, u.id));
    expect(await findSessionUser(token)).toBeNull();
  });
});

describe("yetki", () => {
  test("oturumsuz istek girişe, geçici şifre değiştirme sayfasına yönlenir", async () => {
    expect(await digest(requireUser())).toContain("/giris");
    { const u = await makeUser({ mustChangePassword: true }); await createSession(u.id, u.passwordHash); }
    expect(await digest(requireUser())).toContain("/sifre-degistir");
    expect(await digest(requireUserForPasswordChange())).toBe("ok");
  });
  test("müşteri başka müşteriye ve yönetici işlemlerine erişemez", async () => {
    const [mine, other] = [await makeCustomer(db), await makeCustomer(db)];
    { const u = await makeUser({ customerId: mine.id }); await createSession(u.id, u.passwordHash); }
    expect(await digest(requireCustomerAccess(mine.id))).toBe("ok");
    expect(await digest(requireCustomerAccess(other.id))).toContain("404");
    expect(await digest(requireCustomerAccess("' or 1=1"))).toContain("404");
    expect(await digest(requireAdmin())).toContain("404");
    const token = jar.get("oturum")!;
    await destroySession();
    expect(await findSessionUser(token)).toBeNull();
    { const u = await makeUser({ role: "admin" }); await createSession(u.id, u.passwordHash); }
    expect(await digest(requireAdmin())).toBe("ok");
    expect(await digest(requireCustomerAccess(other.id))).toBe("ok");
  });
  test("müşterisi olmayan client hiçbir müşteriye erişemez", async () => {
    const base = { id: "x", loginId: "X", name: "", email: "", mustChangePassword: false };
    expect(canAccessCustomer({ ...base, role: "client", customerId: null }, (await makeCustomer(db)).id)).toBe(false);
  });
});

describe("deneme sınırı", () => {
  const rule = { limit: 5, windowMinutes: 15 };
  test("eşzamanlı isteklerde sınır kadarına izin verir", async () => {
    const hits = await Promise.all(Array.from({ length: 25 }, () => hitRateLimit("test", "es", rule)));
    expect(hits.filter((h) => h.allowed)).toHaveLength(5);
    expect(new Set(hits.map((h) => h.count)).size).toBe(25);
  });
  test("süre dolunca sıfırlanır, engelliyken uzamaz, başarılı deneme düşülür", async () => {
    for (let i = 0; i < 6; i++) await hitRateLimit("test", "sure", rule);
    const key = `test:${sha256("sure").slice(0, 40)}`;
    const reset = async () => (await db.select().from(t.rateLimits).where(eq(t.rateLimits.key, key)))[0]!.resetAt.getTime();
    const before = await reset();
    expect((await hitRateLimit("test", "sure", rule)).allowed).toBe(false);
    expect(await reset()).toBe(before);
    await db.update(t.rateLimits).set({ resetAt: new Date(Date.now() - 1000) }).where(eq(t.rateLimits.key, key));
    expect(await hitRateLimit("test", "sure", rule)).toEqual({ allowed: true, count: 1 });
    await refundRateLimit("test", "sure");
    expect((await hitRateLimit("test", "sure", rule)).count).toBe(1);
  });
  test("IP sağdan okunur, IPv6 /64'e indirilir", () => {
    expect(clientIp("1.1.1.1, 203.0.113.9")).toBe("203.0.113.9");
    expect(clientIp("1.1.1.1, 203.0.113.9, 10.0.0.1", 2)).toBe("203.0.113.9");
    expect(clientIp("::ffff:203.0.113.9")).toBe("203.0.113.9");
    expect(clientIp("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(clientIp("2001:db8:0:0:5::9")).toBe("2001:db8:0:0::/64");
    expect(clientIp("uydurma")).toBeNull();
    expect(clientIp(null)).toBeNull();
    expect(clientIp("1.1.1.1", 0)).toBeNull();
  });
});

describe("giriş", () => {
  test("olmayan ID, yanlış şifre ve pasif hesap aynı sonucu verir", async () => {
    const u = await makeUser();
    const off = await makeUser({ active: false });
    const attempt = async (loginId: string, password: string) => {
      const r = await authenticate({ loginId, password, ip: null });
      return r.ok ? "ok" : r.reason;
    };
    expect(await attempt("YOK-1", PASSWORD)).toBe("invalid");
    expect(await attempt(u.loginId, "yanlis-sifre-1")).toBe("invalid");
    expect(await attempt(off.loginId, PASSWORD)).toBe("invalid");
    expect(await attempt("' or 1=1 --", PASSWORD)).toBe("invalid");
    expect(await attempt(` ${u.loginId.toLowerCase()} `, PASSWORD)).toBe("ok");
  });
  test("ID'ye saldırı yeni cihazı sınırlar, tanınan cihazı kilitlemez", async () => {
    const u = await makeUser();
    // Saldırgan her istekte farklı IP uydursa da ID sayacı durdurur.
    for (let i = 0; i < LOGIN_RULES.id.limit; i++) await authenticate({ loginId: u.loginId, password: "yanlis-sifre-1", ip: `198.51.100.${i}` });
    expect(await authenticate({ loginId: u.loginId, password: PASSWORD, ip: "203.0.113.1" })).toMatchObject({ ok: false, reason: "limited" });
    const deviceValue = makeDeviceValue(u.loginId)!;
    expect((await authenticate({ loginId: u.loginId, password: PASSWORD, ip: "203.0.113.1", deviceValue })).ok).toBe(true);
    // Başka ID için alınmış veya uydurulmuş çerez işe yaramaz.
    for (const forged of [makeDeviceValue("BASKA-1")!, "a.b", `${deviceValue}x`.replace(/^./, "_")]) {
      expect(readDeviceValue(u.loginId, forged)).toBeNull();
      expect((await authenticate({ loginId: u.loginId, password: PASSWORD, ip: null, deviceValue: forged })).ok).toBe(false);
    }
    expect(deviceCookieName(u.loginId)).not.toContain(u.loginId);
    // Tanınan cihazın da kendi sınırı var.
    for (let i = 0; i < LOGIN_RULES.device.limit; i++) await authenticate({ loginId: u.loginId, password: "yanlis-sifre-1", ip: null, deviceValue });
    expect(await authenticate({ loginId: u.loginId, password: PASSWORD, ip: null, deviceValue })).toMatchObject({ reason: "limited" });
  });
});

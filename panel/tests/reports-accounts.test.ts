import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { t, type Db } from "@/lib/db";
import { decryptJson } from "@/lib/crypto";
import { getAllAccounts, getCredentialPlatforms, getOwnAccounts, platformStates } from "@/lib/reports/accounts";
import { freshDb, makeCustomer } from "./helpers/db";

const web = vi.hoisted(() => ({ user: { id: "", role: "admin", customerId: null as string | null }, jobs: [] as (() => unknown)[], jar: new Map<string, string>() }));
vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => web.user,
  requireAdmin: async () => { if (web.user.role !== "admin") throw new Error("NOT_FOUND"); return web.user; },
}));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); }, notFound: () => { throw new Error("NOT_FOUND"); }, unstable_rethrow() {}, useRouter: () => ({}), usePathname: () => "/" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (k: string) => (web.jar.has(k) ? { value: web.jar.get(k)! } : undefined), set: (k: string, v: string) => void web.jar.set(k, v) }) }));
vi.mock("next/cache", () => ({ refresh() {}, revalidatePath() {} }));
vi.mock("next/server", () => ({ after: (f: () => unknown) => void web.jobs.push(f) }));

const TODAY = "2026-12-20", E = 1_000_000;
let db: Db, a: string, b: string;
const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const html = async (node: unknown) => { const s = await renderToReadableStream(node as Parameters<typeof renderToReadableStream>[0]); await s.allReady; return (await new Response(s).text()).replace(/<!-- -->/g, ""); };

beforeEach(async () => {
  vi.stubEnv("ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("beklenmeyen dış istek"); }));
  db = await freshDb();
  web.jobs.length = 0;
  web.jar.clear();
  a = (await makeCustomer(db, { name: "Birinci İşletme" })).id;
  b = (await makeCustomer(db, { name: "İkinci İşletme" })).id;
  const [admin] = await db.insert(t.users).values({ loginId: "ADM-1", email: "a@example.com", name: "A", role: "admin", passwordHash: "x" }).returning();
  web.user = { id: admin!.id, role: "admin", customerId: null };
});

async function seed() {
  const at = new Date("2026-12-20T08:00:00Z");
  const [cred] = await db.insert(t.platformCredentials).values({ platform: "meta", label: "M", encryptedPayload: "x" }).returning();
  const [eur, fresh] = await db.insert(t.adAccounts).values([
    { customerId: a, platform: "meta", externalId: "1", name: "Meta Euro", currency: "EUR", source: "live", credentialId: cred!.id, lastSyncAt: at, lastSyncError: "GIZLI_NEDEN" },
    { customerId: a, platform: "google", externalId: "2", name: "Google Yeni", currency: "TRY", source: "live", credentialId: cred!.id },
    { customerId: a, platform: "linkedin", externalId: "3", name: "Kopuk", currency: "EUR", source: "live", lastSyncAt: at },
    { customerId: b, platform: "tiktok", externalId: "4", name: "Rakip Hesabı", currency: "EUR", source: "demo", lastSyncAt: at },
  ]).returning();
  const [k] = await db.insert(t.campaigns).values({ adAccountId: eur!.id, externalId: "k", name: "K", status: "active" }).returning();
  const metric = (date: string, cost: number) => ({ adAccountId: eur!.id, campaignId: k!.id, date, costMicros: cost * E, impressions: 1, clicks: 1, conversions: 0, conversionValue: 0 });
  await db.insert(t.dailyMetrics).values([metric("2026-11-19", 500), metric("2026-11-20", 10), metric("2026-12-19", 5), metric("2026-12-20", 900)]);
  await db.insert(t.socialAccounts).values([
    { customerId: a, network: "instagram", externalId: "i1", name: "@birinci", source: "live", credentialId: cred!.id, lastSyncAt: at },
    { customerId: b, network: "facebook", externalId: "f1", name: "Rakip Sayfası", source: "demo", lastSyncAt: at },
  ]);
  return fresh!;
}

describe("bağlı hesaplar sorgusu", () => {
  test("harcama son 30 tam gündür; hiç çekilmemiş hesapta null, harcaması olmayanda 0", async () => {
    await seed();
    const { ads, social } = await getOwnAccounts(a, TODAY);
    expect(ads.map((x) => [x.name, x.currency, x.spendMicros, x.failed])).toEqual([["Google Yeni", "TRY", null, false], ["Meta Euro", "EUR", 15 * E, true], ["Kopuk", "EUR", 0, true]]);
    expect(social.map((x) => [x.network, x.name, x.failed])).toEqual([["instagram", "@birinci", false]]);
  });

  test("müşteri yalnızca kendi hesaplarını görür, hata nedeni hiç dönmez", async () => {
    await seed();
    const own = JSON.stringify(await getOwnAccounts(a, TODAY));
    for (const s of ["Rakip", "GIZLI_NEDEN", "silinmiş", "credential", b]) expect(own).not.toContain(s);
    expect((await getOwnAccounts(b, TODAY)).ads.map((x) => x.name)).toEqual(["Rakip Hesabı"]);
    expect(await getOwnAccounts("00000000-0000-4000-8000-000000000000", TODAY)).toEqual({ ads: [], social: [] });
  });

  test("yönetici tüm işletmeleri nedenleriyle görür; hesabı olmayan işletme de listelenir", async () => {
    await seed();
    await makeCustomer(db, { name: "Hesapsız" });
    const all = await getAllAccounts(TODAY);
    expect(all.map((c) => [c.name, c.ads.length, c.social.length])).toEqual(expect.arrayContaining([["Birinci İşletme", 3, 1], ["İkinci İşletme", 1, 1], ["Hesapsız", 0, 0]]));
    const first = all.find((c) => c.id === a)!;
    expect(first.ads.find((x) => x.platform === "meta")!.reason).toBe("GIZLI_NEDEN");
    expect(first.ads.find((x) => x.name === "Kopuk")!.reason).toContain("yeniden bağlayın");
    expect(platformStates(first.ads, await getCredentialPlatforms()).map((s) => [s.platform, s.accounts, s.ready])).toEqual([["google", 1, false], ["meta", 1, true], ["tiktok", 0, false], ["linkedin", 1, false], ["ai", 0, false]]);
  });
});

describe("sayfalar", () => {
  test("müşteri sayfası oturumdaki müşteriyi gösterir, düğme ve neden içermez; yönetici sayfasına giremez", async () => {
    await seed();
    web.user = { id: "u", role: "client", customerId: a };
    const { default: Own } = await import("@/app/panel/hesaplar/page");
    const page = await html(await Own());
    for (const s of ["Meta Euro", "@birinci", "Güncellenemedi", "Bağlı değil", "—"]) expect(page).toContain(s);
    for (const s of ["Rakip", "GIZLI_NEDEN", "Verileri güncelle", "/admin"]) expect(page).not.toContain(s);
    const { default: Admin } = await import("@/app/admin/hesaplar/page");
    await expect(Admin()).rejects.toThrow("NOT_FOUND");
    const { syncSocialAccountAction } = await import("@/app/admin/hesaplar/actions");
    await expect(syncSocialAccountAction(a)).rejects.toThrow("NOT_FOUND");
  });

  test("yönetici sayfası neden, düğme, rapor ve bağlama yolunu gösterir", async () => {
    await seed();
    const { default: Admin } = await import("@/app/admin/hesaplar/page");
    const page = await html(await Admin());
    for (const s of ["GIZLI_NEDEN", "Verileri güncelle", `/admin/panel/${a}`, "/admin/baglantilar", "Rakip Sayfası", "Demo"]) expect(page).toContain(s);
    const { chooseCustomerAction } = await import("@/app/admin/actions");
    await chooseCustomerAction(b);
    const only = await html(await Admin());
    expect(only).toContain(`/admin/panel/${b}`);
    expect(only).not.toContain(`/admin/panel/${a}`);
    await chooseCustomerAction(crypto.randomUUID()); // olmayan müşteri seçimi değiştirmez
    expect(web.jar.get("musteri")).toBe(b);
    await chooseCustomerAction(null);
    expect(await html(await Admin())).toContain(`/admin/panel/${a}`);
    const { default: Connections } = await import("@/app/admin/baglantilar/page");
    const c = await html(createElement("div", null, await Connections({ searchParams: Promise.resolve({ ekle: "ai" }) })));
    expect(c).toContain("API anahtarı");
    expect(c).not.toMatch(/api\/oauth\/(linkedin|ai)/);
    expect(c).toContain("?ekle=linkedin#token");
  });
});

test("müşteri seçimini yalnızca yönetici değiştirir", async () => {
  const { chooseCustomerAction } = await import("@/app/admin/actions");
  const admin = web.user;
  web.user = { id: "", role: "customer", customerId: a };
  try { await expect(chooseCustomerAction(b)).rejects.toThrow("NOT_FOUND"); } finally { web.user = admin; }
  expect(web.jar.size).toBe(0);
});

describe("token ile bağlama", () => {
  const load = () => import("@/app/admin/baglantilar/actions");
  const reply = (body: unknown, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));

  test("LinkedIn: önce doğrulanır, şifreli saklanır, 60 gün sonra biter", async () => {
    const { addToken } = await load(), token = "AQX-gizli_token.0123456789";
    reply({ elements: [] });
    expect((await addToken(null, form({ platform: "linkedin", label: "Şirket", token })))!.ok).toBe(true);
    const [c] = await db.select().from(t.platformCredentials);
    expect(c!.encryptedPayload).not.toContain(token);
    expect(decryptJson(c!.encryptedPayload)).toEqual({ accessToken: token });
    expect(Math.round((c!.expiresAt!.getTime() - Date.now()) / 86_400_000)).toBe(60);
    expect(JSON.stringify(await db.select().from(t.auditLog))).not.toContain(token);
  });

  test("reddedilen veya bozuk token kaydedilmez ve mesajda görünmez", async () => {
    const { addToken } = await load(), token = "sk-gizli-anahtar-0123456789";
    reply({ error: { message: `bad ${token}` } }, 401);
    const r = await addToken(null, form({ platform: "ai", label: "ChatGPT", token }));
    expect(r!.ok).toBe(false);
    expect(r!.message).not.toContain(token);
    for (const bad of [{ platform: "google" }, { token: "kisa" }, { token: `${token}\r\nX: 1` }]) expect((await addToken(null, form({ platform: "ai", label: "ChatGPT", token, ...bad })))!.ok).toBe(false);
    expect(await db.select().from(t.platformCredentials)).toEqual([]);
  });

  test("ChatGPT Ads'in harfli hesap kimliği müşteriye bağlanır; listede olmayan ve biçimsiz kimlik bağlanmaz", async () => {
    const { addToken, linkAccount } = await load();
    reply({ id: "adacct_123", name: "Acme", currency_code: "EUR", timezone: "Europe/Amsterdam" });
    await addToken(null, form({ platform: "ai", label: "ChatGPT", token: "sk-anahtar-0123456789012" }));
    const [c] = await db.select().from(t.platformCredentials);
    for (const externalId of ["adacct_999", "../x", "a b", ""]) expect((await linkAccount(null, form({ credentialId: c!.id, externalId, customerId: a })))!.ok).toBe(false);
    expect((await linkAccount(null, form({ credentialId: c!.id, externalId: "adacct_123", customerId: a })))!.ok).toBe(true);
    expect((await db.select().from(t.adAccounts).where(eq(t.adAccounts.customerId, a))).map((x) => [x.platform, x.externalId, x.currency, x.timezone])).toEqual([["ai", "adacct_123", "EUR", "Europe/Amsterdam"]]);
    expect(web.jobs).toHaveLength(1);
  });
});

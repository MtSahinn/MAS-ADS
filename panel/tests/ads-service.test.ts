import { asc, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionUser } from "@/lib/contracts";
import type { Db } from "@/lib/db";
import { t } from "@/lib/db";
import { freshDb, makeCustomer } from "./helpers/db";

const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth/session", () => ({ requireAdmin: async () => { if (!session.user) throw new Error("NEXT_NOT_FOUND"); return session.user; } }));

import { GET as callback } from "@/app/api/oauth/[platform]/callback/route";
import { GET as start } from "@/app/api/oauth/[platform]/start/route";
import { POST as cron } from "@/app/api/cron/sync/route";
import { withLock } from "@/lib/ads/lock";
import { consumeState, createState } from "@/lib/ads/oauth";
import { saveCredential } from "@/lib/ads/registry";
import { changeCampaignBudget, changeCampaignStatus, syncAccount, syncAll } from "@/lib/ads/service";
import { decryptJson } from "@/lib/crypto";

let db: Db;
let http = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(async () => {
  db = await freshDb();
  http = vi.fn(async () => { throw new Error("beklenmeyen dış istek"); });
  vi.stubGlobal("fetch", http);
  for (const [k, v] of Object.entries({
    ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"), LIVE_WRITES_ENABLED: "false", APP_URL: "https://panel.example", CRON_SECRET: "cron-gizli",
    META_APP_ID: "111", META_APP_SECRET: "GIZLI-APP", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "",
  })) vi.stubEnv(k, v);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

let seq = 0;
async function makeUser(role: "admin" | "client", customerId: string | null = null, over: Partial<typeof t.users.$inferInsert> = {}): Promise<SessionUser> {
  const [u] = await db.insert(t.users).values({ loginId: `U-${++seq}`, email: "u@example.com", name: "U", role, customerId, passwordHash: "x", mustChangePassword: false, ...over }).returning();
  return u!;
}
async function makeAccount(customerId: string, over: Partial<typeof t.adAccounts.$inferInsert> = {}) {
  const [a] = await db.insert(t.adAccounts).values({ customerId, platform: "google", externalId: `demo-${++seq}`, name: "H", currency: "TRY", source: "demo", ...over }).returning();
  return a!;
}
async function makeCampaign(adAccountId: string, over: Partial<typeof t.campaigns.$inferInsert> = {}) {
  const [c] = await db.insert(t.campaigns).values({ adAccountId, externalId: String(++seq), name: "K", status: "active", dailyBudgetMicros: 100_000_000, ...over }).returning();
  return c!;
}
async function live(customer: Partial<typeof t.customers.$inferInsert> = {}, campaign: Partial<typeof t.campaigns.$inferInsert> = {}) {
  const c = await makeCustomer(db, { canManage: true, maxDailyBudgetMicros: 500_000_000, ...customer });
  const credentialId = await saveCredential("meta", "Meta", { accessToken: "GIZLI-TOKEN", kind: "system" }, null);
  const account = await makeAccount(c.id, { platform: "meta", externalId: String(9000 + ++seq), source: "live", credentialId });
  return { customer: c, account, credentialId, campaign: await makeCampaign(account.id, campaign), client: await makeUser("client", c.id) };
}
const metaOk = async (_u: string, init?: RequestInit) => json(init?.method === "POST" ? { success: true } : { currency: "TRY", daily_budget: "10000" });
const posts = () => http.mock.calls.filter(([, i]) => i?.method === "POST");
const current = async (id: string) => (await db.select().from(t.campaigns).where(eq(t.campaigns.id, id)))[0]!;
const lastAudit = async () => (await db.select().from(t.auditLog).orderBy(asc(t.auditLog.at))).at(-1)!;

/* ---------- Senkron ---------- */
const snapshot = async () => ({
  campaigns: (await db.select().from(t.campaigns).orderBy(asc(t.campaigns.externalId))).map(({ updatedAt: _u, ...c }) => c),
  daily: await db.select().from(t.dailyMetrics).orderBy(asc(t.dailyMetrics.campaignId), asc(t.dailyMetrics.date)),
  geo: await db.select().from(t.geoMetrics).orderBy(asc(t.geoMetrics.date), asc(t.geoMetrics.level), asc(t.geoMetrics.code)),
});

test("ilk senkron 120 gün getirir, ikinci senkron hiçbir şeyi çoğaltmaz", async () => {
  const a = await makeAccount((await makeCustomer(db)).id);
  expect(await syncAccount(a.id)).toEqual({ ok: true });
  const first = await snapshot();
  expect(new Set(first.daily.map((d) => d.date)).size).toBe(120);
  expect(await syncAccount(a.id)).toEqual({ ok: true });
  expect(await snapshot()).toEqual(first);
  expect((await db.select().from(t.adAccounts))[0]).toMatchObject({ lastSyncError: null, lastSyncAt: expect.any(Date) });
}, 40000);

test("canlı senkron: kaybolan kampanya removed olur, listede olmayan kampanyanın harcaması korunur, hata eski veriyi silmez", async () => {
  const { account, campaign, credentialId } = await live({}, { externalId: "1" });
  const range = { from: "2026-12-01", to: "2026-12-02" };
  http.mockImplementation(async (u) => {
    const url = new URL(u);
    if (url.pathname.endsWith("/insights")) {
      return json({ data: url.searchParams.has("breakdowns") ? [] : [{ campaign_id: "2", date_start: "2026-12-01", impressions: "5", clicks: "1", spend: "3" }, { campaign_id: "3", date_start: "2026-12-01", impressions: "5", clicks: "1", spend: "4" }] });
    }
    if (url.pathname.endsWith("/campaigns")) return json({ data: [{ id: "2", name: "Yeni", status: "ACTIVE", daily_budget: "10000" }] });
    return json({ currency: "TRY" });
  });
  expect(await syncAccount(account.id, range)).toEqual({ ok: true });
  expect((await current(campaign.id)).status).toBe("removed");
  const s = await snapshot();
  expect(s.campaigns.map((c) => [c.externalId, c.status])).toEqual([["1", "removed"], ["2", "active"], ["3", "removed"]]);
  expect(s.daily.reduce((x, d) => x + d.costMicros, 0)).toBe(7_000_000);

  http.mockImplementation(async () => json({ error: { code: 190, message: "GIZLI-TOKEN" } }, 400));
  const r = await syncAccount(account.id, range);
  expect(r.ok).toBe(false);
  expect((await snapshot()).daily).toEqual(s.daily);
  const [row] = await db.select().from(t.adAccounts).where(eq(t.adAccounts.id, account.id));
  expect(row!.lastSyncError).toContain("yeniden bağlaması");
  expect(row!.lastSyncError).not.toContain("GIZLI");
  expect((await db.select().from(t.platformCredentials).where(eq(t.platformCredentials.id, credentialId)))[0]!.status).toBe("expired");
});

test("syncAll: bir hesabın hatası diğerlerini durdurmaz, pasif müşteri atlanır", async () => {
  const c = await makeCustomer(db);
  await makeAccount(c.id, { platform: "meta", externalId: "55", source: "live" }); // bağlantısı yok
  const good = await makeAccount(c.id, { platform: "tiktok" });
  await makeAccount((await makeCustomer(db, { active: false })).id);
  expect(await syncAll()).toEqual({ ok: 1, failed: 1 });
  expect((await db.select().from(t.adAccounts).where(eq(t.adAccounts.id, good.id)))[0]!.lastSyncAt).not.toBeNull();
}, 40000);

/* ---------- Yetki ---------- */
test("kilit kapalıyken izinli müşteri değişikliği platforma, veritabanına ve kayda geçer", async () => {
  vi.stubEnv("LIVE_WRITES_ENABLED", "true");
  http.mockImplementation(metaOk);
  const x = await live();
  expect(await changeCampaignStatus(x.client, x.campaign.id, "paused")).toEqual({ ok: true });
  expect(await changeCampaignBudget(x.client, x.campaign.id, 500_000_000)).toEqual({ ok: true });
  expect(await current(x.campaign.id)).toMatchObject({ status: "paused", dailyBudgetMicros: 500_000_000 });
  expect(posts()).toHaveLength(2);
  expect(await lastAudit()).toMatchObject({ action: "campaign.budget", success: true, customerId: x.customer.id, userId: x.client.id, details: { old: 100_000_000, new: 500_000_000 } });
});

type Case = [string, { customer?: object; campaign?: object; env?: string; budget?: number; user?: object; only?: "budget" }, string];
test.each<Case>([
  ["canlı kilit açık", { env: "false" }, "kilidi"],
  ["yönetim izni yok", { customer: { canManage: false } }, "yetkiniz yok"],
  ["müşteri pasif", { customer: { active: false } }, "etkin değil"],
  ["kullanıcı pasif", { user: { active: false } }, "yetkiniz yok"],
  ["silinmiş kampanya", { campaign: { status: "removed" } }, "Silinmiş"],
  ["tavan başka para biriminde", { customer: { maxDailyBudgetCurrency: "CHF" }, only: "budget" }, "yalnızca CHF"],
  ["tavan tanımsız", { customer: { maxDailyBudgetMicros: null }, only: "budget" }, "yetkiniz yok"],
  ["tavanın üstü", { budget: 500_000_001, only: "budget" }, "en fazla"],
  ["sıfır bütçe", { budget: 0, only: "budget" }, "sıfırdan büyük"],
  ["eksi bütçe", { budget: -5, only: "budget" }, "sıfırdan büyük"],
  ["küsuratlı bütçe", { budget: 1.5, only: "budget" }, "sıfırdan büyük"],
  ["NaN bütçe", { budget: NaN, only: "budget" }, "sıfırdan büyük"],
  ["bütçe reklam setinde", { campaign: { dailyBudgetMicros: null }, only: "budget" }, "günlük bütçesi yok"],
  ["ortak bütçe", { campaign: { budgetShared: true }, only: "budget" }, "ortak bütçe"],
])("reddedilir, platforma istek gitmez: %s", async (_name, o, text) => {
  vi.stubEnv("LIVE_WRITES_ENABLED", o.env ?? "true");
  const x = await live(o.customer, o.campaign);
  // Oturumdaki kopya bilerek eskidir; karar veritabanından verilmeli.
  if (o.user) await db.update(t.users).set(o.user).where(eq(t.users.id, x.client.id));
  const runs = [() => changeCampaignBudget(x.client, x.campaign.id, o.budget ?? 200_000_000)];
  if (!o.only) runs.push(() => changeCampaignStatus(x.client, x.campaign.id, "paused"));
  for (const run of runs) {
    expect(await run()).toEqual({ ok: false, error: expect.stringContaining(text) });
    expect(await lastAudit()).toMatchObject({ success: false });
  }
  expect(http).not.toHaveBeenCalled();
  const { updatedAt: _a, ...now } = await current(x.campaign.id), { updatedAt: _b, ...before } = x.campaign;
  expect(now).toEqual(before);
});

test("başkasının kampanyası, olmayan ve bozuk kimlik aynı yanıtı verir; sahte oturum rolü işe yaramaz", async () => {
  vi.stubEnv("LIVE_WRITES_ENABLED", "true");
  const mine = await live(), other = await live();
  const answers = await Promise.all([other.campaign.id, crypto.randomUUID(), "x' or 1=1"].map((id) => changeCampaignStatus(mine.client, id, "paused")));
  expect(answers).toEqual(Array(3).fill({ ok: false, error: "Kampanya bulunamadı." }));
  const forged = { ...mine.client, role: "admin" as const, customerId: other.customer.id };
  expect((await changeCampaignBudget(forged, other.campaign.id, 1_000_000)).ok).toBe(false);
  expect(http).not.toHaveBeenCalled();
  // Başka müşterinin kayıt defterine iz düşmez.
  expect(await db.select().from(t.auditLog).where(eq(t.auditLog.customerId, other.customer.id))).toHaveLength(0);
});

test("yönetici tavana ve canManage'e takılmaz ama canlı kilide ve ortak bütçeye takılır", async () => {
  http.mockImplementation(metaOk);
  const x = await live({ canManage: false, maxDailyBudgetMicros: null });
  const admin = await makeUser("admin");
  expect((await changeCampaignBudget(admin, x.campaign.id, 900_000_000)).ok).toBe(false);
  vi.stubEnv("LIVE_WRITES_ENABLED", "true");
  expect(await changeCampaignBudget(admin, x.campaign.id, 900_000_000)).toEqual({ ok: true });
  await db.update(t.campaigns).set({ budgetShared: true }).where(eq(t.campaigns.id, x.campaign.id));
  expect((await changeCampaignBudget(admin, x.campaign.id, 900_000_000)).ok).toBe(false);
  expect(posts()).toHaveLength(1);
});

test("platform reddederse veritabanı değişmez, bir kez denenir ve başarısızlık kaydedilir", async () => {
  vi.stubEnv("LIVE_WRITES_ENABLED", "true");
  http.mockImplementation(async () => json({ error: { code: 2, message: "GIZLI-TOKEN" } }, 500));
  const x = await live();
  const r = await changeCampaignStatus(x.client, x.campaign.id, "paused");
  expect(r).toEqual({ ok: false, error: expect.stringContaining("uygulanmış olabilir") });
  expect(http).toHaveBeenCalledTimes(1);
  expect((await current(x.campaign.id)).status).toBe("active");
  const log = await lastAudit();
  expect(log).toMatchObject({ success: false, details: { old: "active", new: "paused" } });
  expect(JSON.stringify(log)).not.toContain("GIZLI");
});

test("demo değişikliği yalnızca yerelde kalır ve senkronla geri alınmaz", async () => {
  const c = await makeCustomer(db, { canManage: true, maxDailyBudgetMicros: 9_000_000_000 });
  const a = await makeAccount(c.id);
  await syncAccount(a.id, { from: "2026-12-01", to: "2026-12-02" });
  const [k] = await db.select().from(t.campaigns).where(eq(t.campaigns.status, "active"));
  const client = await makeUser("client", c.id);
  expect(await changeCampaignStatus(client, k!.id, "paused")).toEqual({ ok: true });
  expect(await changeCampaignBudget(client, k!.id, 77_000_000)).toEqual({ ok: true });
  await syncAccount(a.id, { from: "2026-12-01", to: "2026-12-02" });
  expect(await current(k!.id)).toMatchObject({ status: "paused", dailyBudgetMicros: 77_000_000 });
  expect(http).not.toHaveBeenCalled();
});

/* ---------- OAuth ---------- */
test("state tek kullanımlık, kullanıcıya, platforma ve süreye bağlıdır", async () => {
  const a = await makeUser("admin"), b = await makeUser("admin");
  const s = await createState("meta", a.id);
  expect((await db.select().from(t.oauthStates))[0]!.stateHash).not.toBe(s);
  expect(await consumeState("meta", b.id, s)).toBe(false);
  expect(await consumeState("google", a.id, s)).toBe(false);
  expect(await consumeState("meta", a.id, s)).toBe(true);
  expect(await consumeState("meta", a.id, s)).toBe(false);
  const old = await createState("meta", a.id);
  await db.update(t.oauthStates).set({ expiresAt: new Date(0) });
  expect(await consumeState("meta", a.id, old)).toBe(false);
});

test("OAuth akışı: yönlendirme, uzun ömürlü token, şifreli saklama, tekrar kullanım reddi", async () => {
  const params = Promise.resolve({ platform: "meta" });
  await expect(start(new Request("https://x/"), { params })).rejects.toThrow("NEXT_NOT_FOUND");
  session.user = await makeUser("admin");
  const to = new URL((await start(new Request("https://x/"), { params })).headers.get("location")!);
  expect(to.pathname).toBe("/v27.0/dialog/oauth");
  expect(to.searchParams.get("redirect_uri")).toBe("https://panel.example/api/oauth/meta/callback");
  http.mockImplementation(async (u) => json(new URL(u).searchParams.has("code") ? { access_token: "KISA" } : { access_token: "GIZLI-UZUN", expires_in: 5_184_000 }));
  const back = () => callback(new NextRequest(`https://x/api/oauth/meta/callback?code=abc&state=${to.searchParams.get("state")}`), { params });
  expect((await back()).headers.get("location")).toMatch(/^https:\/\/panel\.example\/admin\/baglantilar\?tamam=baglandi/);
  const [row] = await db.select().from(t.platformCredentials);
  expect(row!.encryptedPayload).not.toContain("GIZLI");
  expect(decryptJson(row!.encryptedPayload)).toEqual({ accessToken: "GIZLI-UZUN", kind: "user" });
  expect(row!.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 50 * 86_400_000);
  expect((await back()).headers.get("location")).toContain("hata=durum");
  expect(http).toHaveBeenCalledTimes(2);
  expect(await db.select().from(t.platformCredentials)).toHaveLength(1);
  expect((await start(new Request("https://x/"), { params: Promise.resolve({ platform: "google" }) })).headers.get("location")).toContain("hata=ayar");
  session.user = null;
});

/* ---------- Zamanlanmış görev ---------- */
test("cron: yetki, tanımsız anahtar ve çakışan çalışma", async () => {
  const call = (auth?: string) => cron(new Request("https://x/api/cron/sync", { method: "POST", headers: auth ? { authorization: auth } : {} }));
  expect((await call()).status).toBe(401);
  expect((await call("Bearer yanlis")).status).toBe(401);
  const ok = await call("Bearer cron-gizli");
  expect([ok.status, await ok.json()]).toEqual([200, { ok: 0, failed: 0, social: { ok: 0, failed: 0 } }]);
  await withLock("cron-sync", 60_000, async () => { expect((await call("Bearer cron-gizli")).status).toBe(409); });
  expect((await call("Bearer cron-gizli")).status).toBe(200);
  await db.insert(t.rateLimits).values({ key: "lock:cron-sync", count: 1, resetAt: new Date(0) });
  expect((await call("Bearer cron-gizli")).status).toBe(200);
  vi.stubEnv("CRON_SECRET", "");
  expect((await call("Bearer ")).status).toBe(503);
});

test("müşteri, bütçesi tavanın üstünde olan kampanyayı başlatamaz ama durdurabilir; yönetici başlatabilir", async () => {
  vi.stubEnv("LIVE_WRITES_ENABLED", "true");
  http.mockImplementation(metaOk);
  const x = await live({}, { status: "paused", dailyBudgetMicros: 900_000_000 });
  expect(await changeCampaignStatus(x.client, x.campaign.id, "active")).toEqual({ ok: false, error: expect.stringContaining("üst sınırınızın") });
  expect(posts()).toHaveLength(0);
  expect(await changeCampaignStatus(await makeUser("admin"), x.campaign.id, "active")).toEqual({ ok: true });
  expect(await changeCampaignStatus(x.client, x.campaign.id, "paused")).toEqual({ ok: true });
});

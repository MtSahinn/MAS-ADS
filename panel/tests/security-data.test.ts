/** Bağımsız inceleme: para, canlı kilit, senkron bütünlüğü ve kiracı ayrımı için koruma testleri. */
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createMetaAdapter } from "@/lib/ads/meta";
import { createTiktokAdapter } from "@/lib/ads/tiktok";
import { saveCredential } from "@/lib/ads/registry";
import { changeCampaignBudget, changeCampaignStatus, syncAccount } from "@/lib/ads/service";
import type { RemoteCampaign, SessionUser } from "@/lib/contracts";
import { t, type Db } from "@/lib/db";
import { getAccounts, getCampaigns, getCurrencies, getGeo, getTotals } from "@/lib/reports/queries";
import { freshDb, makeCustomer } from "./helpers/db";

let db: Db;
let http: ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<Response>>>;
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const RANGE = { from: "2026-12-01", to: "2026-12-02" };

beforeEach(async () => {
  db = await freshDb();
  http = vi.fn(async () => { throw new Error("beklenmeyen dış istek"); });
  vi.stubGlobal("fetch", http);
  for (const [k, v] of Object.entries({ ENCRYPTION_KEY: Buffer.alloc(32, 5).toString("base64"), LIVE_WRITES_ENABLED: "true", META_APP_SECRET: "GIZLI-APP" })) vi.stubEnv(k, v);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

let seq = 0;
async function live(externalId = String(7000 + ++seq)) {
  const c = await makeCustomer(db, { canManage: true, maxDailyBudgetMicros: 500_000_000 });
  const credentialId = await saveCredential("meta", "Meta", { accessToken: "GIZLI-TOKEN", kind: "system" }, null);
  const [a] = await db.insert(t.adAccounts).values({ customerId: c.id, platform: "meta", externalId, name: `Hesap ${c.id}`, currency: "TRY", source: "live", credentialId }).returning();
  const [k] = await db.insert(t.campaigns).values({ adAccountId: a!.id, externalId: "1", name: "K", status: "active", dailyBudgetMicros: 100_000_000 }).returning();
  const [u] = await db.insert(t.users).values({ loginId: `D-${++seq}`, email: "d@example.com", name: "D", role: "client", customerId: c.id, passwordHash: "x", mustChangePassword: false }).returning();
  return { customer: c, account: a!, campaign: k!, client: u! as SessionUser };
}

/* ---------- Para ---------- */
const campaign: RemoteCampaign = { externalId: "9", name: "K", status: "active", objective: null, dailyBudgetMicros: 1, budgetExternalId: null, budgetShared: false };
test.each([
  ["TRY", "25000"], ["EUR", "25000"], ["KWD", "25000"], ["JPY", "250"], ["KRW", "250"], ["HUF", "250"], ["TWD", "250"], ["CLP", "250"], ["VND", "250"],
])("Meta 250 birimlik bütçeyi %s için doğru alt birimle yazar", async (currency, sent) => {
  const calls: RequestInit[] = [];
  const a = createMetaAdapter({ accessToken: "T" }, { fetch: async (_u, i) => { if (i?.method === "POST") { calls.push(i); return json({ success: true }); } return json({ currency, daily_budget: "1" }); } });
  await a.setDailyBudget("1", campaign, 250_000_000);
  expect(calls).toHaveLength(1);
  expect(new URLSearchParams(String(calls[0]!.body)).get("daily_budget")).toBe(sent);
});
test("Meta alt birimi olmayan para biriminde küsurat göndermez; TikTok ana birimle yazar", async () => {
  const post = vi.fn();
  const meta = createMetaAdapter({ accessToken: "T" }, { fetch: async (_u, i) => { if (i?.method === "POST") post(); return json({ currency: "JPY", daily_budget: "1" }); } });
  await expect(meta.setDailyBudget("1", campaign, 250_500_000)).rejects.toThrow("küsuratlı");
  expect(post).not.toHaveBeenCalled();
  let body: unknown;
  const tiktok = createTiktokAdapter({ accessToken: "T", appId: "1", appSecret: "S" }, { fetch: async (_u, i) => {
    if (i?.method === "POST") { body = JSON.parse(String(i.body)); return json({ code: 0, data: {} }); }
    return json({ code: 0, data: { list: [{ campaign_id: "9", budget_mode: "BUDGET_MODE_DAY", budget: 100 }], page_info: { total_page: 1 } } });
  } });
  await tiktok.setDailyBudget("1", campaign, 250_500_000);
  expect(body).toMatchObject({ campaign_id: "9", budget: 250.5 });
});

/* ---------- Canlı kilit ve hedef ---------- */
test.each(["false", "", "TRUE", "1", "true "])("canlı kilit yalnızca tam 'true' ile açılır: %j", async (value) => {
  vi.stubEnv("LIVE_WRITES_ENABLED", value);
  const x = await live();
  expect((await changeCampaignStatus(x.client, x.campaign.id, "paused")).ok).toBe(false);
  expect((await changeCampaignBudget(x.client, x.campaign.id, 1_000_000)).ok).toBe(false);
  expect(http).not.toHaveBeenCalled();
});

test("hesap başka müşteriye yeniden bağlanınca eski kampanya kimliği hiçbir şeyi hedeflemez", async () => {
  const old = await live("4242");
  await db.delete(t.adAccounts).where(eq(t.adAccounts.id, old.account.id));
  const next = await live("4242");
  expect(await changeCampaignStatus(old.client, old.campaign.id, "paused")).toEqual({ ok: false, error: "Kampanya bulunamadı." });
  expect(await changeCampaignStatus(old.client, next.campaign.id, "paused")).toEqual({ ok: false, error: "Kampanya bulunamadı." });
  expect(http).not.toHaveBeenCalled();
});

/* ---------- Senkron ---------- */
test("yazma yarıda kalırsa eski metrikler ve kampanyalar bütünüyle geri gelir", async () => {
  const x = await live();
  await db.insert(t.dailyMetrics).values({ campaignId: x.campaign.id, adAccountId: x.account.id, date: "2026-12-01", impressions: 10, clicks: 1, costMicros: 5_000_000, conversions: 1, conversionValue: 2 });
  await db.insert(t.geoMetrics).values({ adAccountId: x.account.id, date: "2026-12-01", level: "country", code: "TR", name: "Türkiye", impressions: 10, clicks: 1, costMicros: 5_000_000, conversions: null });
  const read = async () => [await db.select().from(t.campaigns), await db.select().from(t.dailyMetrics), await db.select().from(t.geoMetrics)];
  const before = await read();
  const row = { campaign_id: "2", date_start: "2026-12-01", impressions: "5", clicks: "1", spend: "3" };
  http.mockImplementation(async (u) => {
    const url = new URL(u);
    if (url.pathname.endsWith("/insights")) return json({ data: url.searchParams.has("breakdowns") ? [] : [row, row] }); // aynı anahtar iki kez: ekleme hata verir
    return url.pathname.endsWith("/campaigns") ? json({ data: [{ id: "2", name: "Yeni", status: "ACTIVE" }] }) : json({ currency: "TRY" });
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await syncAccount(x.account.id, RANGE)).ok).toBe(false);
  expect(await read()).toEqual(before);
});

/* ---------- Kiracı ayrımı ---------- */
test("rapor sorguları başka müşterinin satırını, müşteri görünümü hata ayrıntısını döndürmez", async () => {
  const a = await live(), b = await live();
  await db.update(t.adAccounts).set({ lastSyncError: "teknik ayrıntı" });
  for (const x of [a, b]) {
    await db.insert(t.dailyMetrics).values({ campaignId: x.campaign.id, adAccountId: x.account.id, date: "2026-12-01", impressions: 10, clicks: 1, costMicros: 5_000_000, conversions: 1, conversionValue: 2 });
    await db.insert(t.geoMetrics).values({ adAccountId: x.account.id, date: "2026-12-01", level: "country", code: "TR", name: "Türkiye", impressions: 10, clicks: 1, costMicros: 5_000_000, conversions: null });
  }
  const scope = { customerId: a.customer.id, range: RANGE, currency: "TRY" };
  const campaigns = await getCampaigns(scope), accounts = await getAccounts(a.customer.id, false);
  expect((await getTotals(scope)).costMicros).toBe(5_000_000);
  expect((await getCurrencies(a.customer.id, RANGE))[0]!.costMicros).toBe(5_000_000);
  expect((await getGeo(scope, "country")).rows).toMatchObject([{ costMicros: 5_000_000, conversions: null }]);
  expect(campaigns.map((c) => c.id)).toEqual([a.campaign.id]);
  const sent = JSON.stringify([campaigns, accounts]);
  for (const secret of ["teknik ayrıntı", "GIZLI", b.customer.id, b.account.id, "encryptedPayload", "credentialId"]) expect(sent).not.toContain(secret);
  expect(accounts[0]).toMatchObject({ syncFailed: true, syncError: null });
});

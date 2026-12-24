import { describe, expect, test } from "vitest";
import { chunkRange, dateIn, isIsoDate } from "@/lib/ads/dates";
import { AdsApiError } from "@/lib/ads/errors";
import { createGoogleAdapter } from "@/lib/ads/google";
import { createMetaAdapter } from "@/lib/ads/meta";
import { createTiktokAdapter } from "@/lib/ads/tiktok";
import type { FetchLike } from "@/lib/ads/http";
import type { RemoteCampaign } from "@/lib/contracts";

type Call = { url: URL; method: string; headers: Record<string, string>; body: string; init: RequestInit };
type Reply = { status?: number; body: unknown; headers?: Record<string, string> } | Error;
function fake(handler: (c: Call, n: number) => Reply) {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init = {}) => {
    const c = { url: new URL(url), method: init.method ?? "GET", headers: (init.headers ?? {}) as Record<string, string>, body: String(init.body ?? ""), init };
    calls.push(c);
    const r = handler(c, calls.length);
    if (r instanceof Error) throw r;
    return new Response(typeof r.body === "string" ? r.body : JSON.stringify(r.body), { status: r.status ?? 200, headers: r.headers });
  };
  return { calls, deps: { fetch, sleep: async () => {} } };
}
const caught = async (p: Promise<unknown>) => p.then(() => { throw new Error("hata bekleniyordu"); }, (e: unknown) => e as AdsApiError);
const range = { from: "2026-12-01", to: "2026-12-10" };
const campaign: RemoteCampaign = { externalId: "77", name: "K", status: "active", objective: null, dailyBudgetMicros: 1e8, budgetExternalId: "9", budgetShared: false };

describe("Google", () => {
  const cfg = { clientId: "cid", clientSecret: "GIZLI-SECRET", refreshToken: "GIZLI-REFRESH", loginCustomerId: "111-222-3333" };
  const google = (reply: (query: string, c: Call, n: number) => Reply, over = {}) => {
    const f = fake((c, n) => (c.url.host === "oauth2.googleapis.com" ? { body: { access_token: "GIZLI-ACCESS", expires_in: 3600 } } : reply(c.body ? (JSON.parse(c.body).query ?? "") : "", c, n)));
    return { ...f, api: () => f.calls.filter((c) => c.url.host === "googleads.googleapis.com"), adapter: createGoogleAdapter({ ...cfg, ...over }, f.deps) };
  };

  test("searchStream dizisindeki tüm partiler ve metin int64 değerler okunur", async () => {
    const g = google(() => ({ body: [
      { results: [{ campaign: { id: "1" }, segments: { date: "2026-12-01" }, metrics: { impressions: "1000", clicks: "50", costMicros: "12345678901", conversions: 2.5, conversionsValue: 99.5 } }] },
      { results: [{ campaign: { id: "2" }, segments: { date: "2026-12-02" }, metrics: { impressions: "7" } }] },
    ] }));
    expect(await g.adapter.fetchDaily("123", range)).toEqual([
      { campaignExternalId: "1", date: "2026-12-01", impressions: 1000, clicks: 50, costMicros: 12345678901, conversions: 2.5, conversionValue: 99.5 },
      { campaignExternalId: "2", date: "2026-12-02", impressions: 7, clicks: 0, costMicros: 0, conversions: 0, conversionValue: 0 },
    ]);
    const c = g.api()[0]!;
    expect(c.url.pathname).toBe("/v26/customers/123/googleAds:searchStream");
    expect(c.headers["login-customer-id"]).toBe("1112223333");
    expect(Object.keys(c.headers).map((h) => h.toLowerCase())).not.toContain("developer-token");
    expect(c.init.redirect).toBe("error");
  });

  test("kampanya: paylaşılan ve günlük olmayan bütçe ayırt edilir", async () => {
    const row = (id: string, budget: object) => ({ campaign: { id, name: `K${id}`, status: "ENABLED" }, campaignBudget: { id: "9", amountMicros: "5000000", period: "DAILY", ...budget } });
    const g = google(() => ({ body: [{ results: [row("1", {}), row("2", { explicitlyShared: true }), row("3", { referenceCount: "2" }), row("4", { period: "CUSTOM_PERIOD" })] }] }));
    const r = await g.adapter.fetchCampaigns("123");
    expect(r.map((c) => [c.dailyBudgetMicros, c.budgetShared])).toEqual([[5e6, false], [5e6, true], [5e6, true], [null, false]]);
  });

  test("bölge: her ülke için en çok kapsayan tek segment seçilir, iki kez sayılmaz", async () => {
    const m = (impressions: number) => ({ impressions: String(impressions), clicks: "1", costMicros: "10", conversions: 1 });
    const row = (country: string, seg: object, imp: number) => ({ userLocationView: { countryCriterionId: country }, segments: { date: "2026-12-01", ...seg }, metrics: m(imp) });
    const g = google((q) => {
      if (q.includes("FROM geo_target_constant")) {
        return { body: [{ results: [["2792", "Turkey", "TR"], ["2276", "Germany", "DE"], ["5", "Istanbul", "TR"], ["6", "Izmir", "TR"], ["7", "Bavaria", "DE"]].map(([id, name, countryCode]) => ({ geoTargetConstant: { id, name, countryCode } })) }] };
      }
      if (q.includes("geo_target_region")) return { body: [{ results: [row("2276", { geoTargetRegion: "geoTargetConstants/7" }, 20), row("2792", {}, 100)] }] };
      if (q.includes("geo_target_province")) return { body: [{ results: [row("2792", { geoTargetProvince: "geoTargetConstants/5" }, 60), row("2792", { geoTargetProvince: "geoTargetConstants/6" }, 40)] }] };
      if (q.includes("geo_target_state")) throw new Error("gereksiz sorgu");
      if (/geo_target_(city|postal_code)/.test(q)) return { body: [] };
      return { body: [{ results: [row("2792", {}, 100), row("2276", {}, 20)] }] };
    });
    const r = await g.adapter.fetchGeo("123", range);
    expect(r.map((x) => [x.level, x.code, x.impressions])).toEqual([["country", "TR", 100], ["country", "DE", 20], ["region", "?:Bavaria", 20], ["region", "TR-34", 60], ["region", "TR-35", 40]]);
  });

  const dutch = (cityReply: () => Reply) => google((q) => {
    const row = (seg: object, impressions: string) => ({ userLocationView: { countryCriterionId: "2528" }, segments: { date: "2026-12-01", ...seg }, metrics: { impressions, clicks: "1", costMicros: "10", conversions: 1 } });
    const c = (id: string) => `geoTargetConstants/${id}`;
    if (q.includes("FROM geo_target_constant")) {
      return { body: [{ results: [["2528", "Netherlands", "Netherlands"], ["20770", "South Holland", "South Holland,Netherlands"], ["1010751", "Rotterdam", "Rotterdam,South Holland,Netherlands"], ["99", "Nergens", "Nergens,South Holland,Netherlands"], ["9065299", "3011", "3011,South Holland,Netherlands"]]
        .map(([id, name, canonicalName]) => ({ geoTargetConstant: { id, name, canonicalName, countryCode: "NL" } })) }] };
    }
    if (q.includes("geo_target_city")) return cityReply();
    if (q.includes("geo_target_postal_code")) return { body: [{ results: [row({ geoTargetPostalCode: c("9065299") }, "30"), row({}, "70")] }] };
    if (q.includes("geo_target_province")) return { body: [{ results: [row({ geoTargetProvince: c("20770") }, "100")] }] };
    return { body: [{ results: [row({}, "100")] }] };
  });
  const cities = () => ({ body: [{ results: ["1010751", "99", null].map((id, i) => ({ userLocationView: { countryCriterionId: "2528" }, segments: { date: "2026-12-01", ...(id && { geoTargetCity: `geoTargetConstants/${id}` }) }, metrics: { impressions: String([60, 25, 15][i]), clicks: "1", costMicros: "10", conversions: 1 } })) }] });
  test("Hollanda: ilçe belediye koduna, posta kodu mahalleye çevrilir; bilinmeyen atılmaz", async () => {
    const r = await dutch(cities).adapter.fetchGeo("123", range);
    expect(r.map((x) => [x.level, x.code, x.name, x.impressions])).toEqual([
      ["country", "NL", "Hollanda", 100], ["region", "NL-ZH", "Zuid-Holland", 100],
      ["city", "GM0599", "Rotterdam", 60], ["city", "?NL:Nergens, South Holland", "Nergens, South Holland", 25], ["city", "?NL:Bilinmeyen", "Bilinmeyen", 15],
      ["postal", "NL-3011", "3011 Stadsdriehoek", 30], ["postal", "?NL:Bilinmeyen", "Bilinmeyen", 70],
    ]);
  });
  test("Google ilçe alanını reddederse diğer düzeyler yine gelir; yetki hatası gizlenmez", async () => {
    const error = (status: number, code: string) => () => ({ status, body: [{ error: { code: status, status: code, message: "x" } }] });
    const r = await dutch(error(400, "INVALID_ARGUMENT")).adapter.fetchGeo("123", range);
    expect([...new Set(r.map((x) => x.level))]).toEqual(["country", "region", "postal"]);
    await expect(dutch(error(403, "PERMISSION_DENIED")).adapter.fetchGeo("123", range)).rejects.toThrow();
  });

  /** city: [konum no, gösterim][], district: aynı veya hata */
  const turkish = (city: [string | null, number][], district: [string | null, number][] | Reply) => google((q) => {
    const row = (seg: object, n: number) => ({ userLocationView: { countryCriterionId: "2792" }, segments: { date: "2026-12-01", ...seg }, metrics: { impressions: String(n), clicks: "1", costMicros: "10", conversions: 1 } });
    const list = (field: string, rows: [string | null, number][]) => ({ body: [{ results: rows.map(([id, n]) => row(id ? { [field]: `geoTargetConstants/${id}` } : {}, n)) }] });
    if (q.includes("FROM geo_target_constant")) {
      return { body: [{ results: [["2792", "Turkiye", "Turkiye"], ["21069", "Istanbul", "Istanbul,Turkiye"], ["1012782", "Istanbul", "Istanbul,Istanbul,Turkiye"], ["9198585", "Kadikoy", "Kadikoy,Istanbul,Turkiye"], ["9999999", "Sile", "Sile,Sile,Istanbul,Turkiye"]]
        .map(([id, name, canonicalName]) => ({ geoTargetConstant: { id, name, canonicalName, countryCode: "TR" } })) }] };
    }
    if (q.includes("geo_target_city")) return list("geoTargetCity", city);
    if (q.includes("geo_target_district")) return Array.isArray(district) ? list("geoTargetDistrict", district) : district;
    if (q.includes("geo_target_postal_code")) return { body: [] };
    if (q.includes("geo_target_province")) return list("geoTargetProvince", [["21069", 100]]);
    return { body: [{ results: [row({}, 100)] }] };
  });
  const cityRows = async (g: ReturnType<typeof turkish>) => (await g.adapter.fetchGeo("123", range)).filter((r) => r.level === "city").map((r) => [r.code, r.impressions]);
  const lost = "?TR-34:İstanbul (ilçesi belirsiz)";
  test("Türkiye: city ve district toplanmaz, ilçeye daha çok yerleştiren alan seçilir", async () => {
    expect(await cityRows(turkish([["1012782", 100]], [["9198585", 40], ["9999999", 20], [null, 40]]))).toEqual([["TR-34-kadikoy", 40], ["TR-34-sile", 20], ["?TR:Bilinmeyen", 40]]);
    expect(await cityRows(turkish([["9198585", 70], ["1012782", 30]], [["9198585", 40], [null, 60]]))).toEqual([["TR-34-kadikoy", 70], [lost, 30]]);
    expect(await cityRows(turkish([["1012782", 100]], [[null, 100]]))).toEqual([[lost, 100]]);
  });
  test("Türkiye: district alanı reddedilirse city kullanılır; Hollanda'da district hiç sorulmaz", async () => {
    const rejected: Reply = { status: 400, body: [{ error: { code: 400, status: "INVALID_ARGUMENT", message: "x" } }] };
    expect(await cityRows(turkish([["1012782", 100]], rejected))).toEqual([[lost, 100]]);
    const nl = dutch(cities);
    await nl.adapter.fetchGeo("123", range);
    expect(nl.api().some((c) => c.body.includes("geo_target_district"))).toBe(false);
  });

  test("durum ve bütçe değişikliği doğru kaynağa gider", async () => {
    const g = google((q) => (q ? { body: [{ results: [{ campaign: { id: "77", status: "ENABLED" }, campaignBudget: { id: "9", amountMicros: "1", period: "DAILY" } }] }] } : { body: { results: [{}] } }));
    await g.adapter.setCampaignStatus("123", "77", "paused");
    await g.adapter.setDailyBudget("123", campaign, 250_000_000);
    const [status, , budget] = g.api();
    expect(status!.url.pathname).toBe("/v26/customers/123/campaigns:mutate");
    expect(JSON.parse(status!.body)).toEqual({ operations: [{ updateMask: "status", update: { resourceName: "customers/123/campaigns/77", status: "PAUSED" } }] });
    expect(budget!.url.pathname).toBe("/v26/customers/123/campaignBudgets:mutate");
    expect(JSON.parse(budget!.body)).toEqual({ operations: [{ updateMask: "amountMicros", update: { resourceName: "customers/123/campaignBudgets/9", amountMicros: "250000000" } }] });
  });

  test("canlıda paylaşılan hale gelmiş bütçe değiştirilmez", async () => {
    const g = google(() => ({ body: [{ results: [{ campaign: { id: "77" }, campaignBudget: { id: "9", amountMicros: "1", explicitlyShared: true } }] }] }));
    await expect(g.adapter.setDailyBudget("123", campaign, 5e6)).rejects.toThrow("bütçe buradan değiştirilemez");
    expect(g.api().some((c) => c.url.pathname.endsWith(":mutate"))).toBe(false);
  });

  test("test erişimi hatası anlaşılır; hata token içermez", async () => {
    const g = google(() => ({ status: 403, body: [{ error: { code: 403, message: "token GIZLI-ACCESS", status: "PERMISSION_DENIED", details: [{ errors: [{ errorCode: { authorizationError: "CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION" }, message: "x" }] }] } }] }));
    const e = await caught(g.adapter.fetchCampaigns("123"));
    expect(e).toMatchObject({ kind: "permission", code: "CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION" });
    expect(e.message).toContain("test hesaplarına");
    expect(JSON.stringify(e) + e.stack + String(e)).not.toContain("GIZLI");
  });

  test("iptal edilmiş yenileme token'ı auth hatasıdır", async () => {
    const f = fake(() => ({ status: 400, body: { error: "invalid_grant", error_description: "GIZLI-REFRESH" } }));
    const e = await caught(createGoogleAdapter(cfg, f.deps).fetchCampaigns("123"));
    expect(e.kind).toBe("auth");
    expect(String(e)).not.toContain("GIZLI");
  });

  test("GAQL ve URL enjeksiyonu istek atılmadan reddedilir", async () => {
    const g = google(() => ({ body: [] }));
    await expect(g.adapter.fetchCampaigns("1/../2")).rejects.toThrow(AdsApiError);
    await expect(g.adapter.fetchDaily("1", { from: "2026-12-01' OR 1=1", to: "2026-12-02" })).rejects.toThrow(RangeError);
    await expect(g.adapter.setCampaignStatus("1", "7'; x", "paused")).rejects.toThrow(AdsApiError);
    expect(g.calls).toHaveLength(0);
  });

  test("MCC varken yalnızca yönetici olmayan alt hesaplar listelenir", async () => {
    const g = google(() => ({ body: [{ results: [{ customerClient: { id: "1", manager: true } }, { customerClient: { id: "2", descriptiveName: "Mağaza", currencyCode: "TRY", timeZone: "Europe/Istanbul" } }] }] }));
    expect(await g.adapter.listAccounts()).toEqual([{ externalId: "2", name: "Mağaza", currency: "TRY", timezone: "Europe/Istanbul" }]);
    expect(g.api()).toHaveLength(1);
  });
});

describe("yeniden deneme", () => {
  const cfg = { accessToken: "GIZLI-TOKEN", appSecret: "GIZLI-APP" };
  test("okuma: 429 ve 5xx yeniden denenir, retry-after dikkate alınır", async () => {
    const waits: number[] = [];
    const f = fake((_c, n) => (n === 1 ? { status: 429, body: "", headers: { "retry-after": "7" } } : n === 2 ? { status: 503, body: "<html>" } : { body: { data: [] } }));
    await createMetaAdapter(cfg, { ...f.deps, sleep: async (ms) => { waits.push(ms); } }).listAccounts();
    expect(f.calls).toHaveLength(3);
    expect(waits[0]).toBe(7000);
  });
  test("okuma: 400 yeniden denenmez, sürekli 500 sonunda durur", async () => {
    const bad = fake(() => ({ status: 400, body: { error: { code: 100 } } }));
    expect((await caught(createMetaAdapter(cfg, bad.deps).listAccounts())).kind).toBe("invalid");
    expect(bad.calls).toHaveLength(1);
    const down = fake(() => ({ status: 500, body: {} }));
    expect((await caught(createMetaAdapter(cfg, down.deps).listAccounts())).kind).toBe("temporary");
    expect(down.calls).toHaveLength(4);
  });
  test.each([["429", { status: 429, body: {} }], ["500", { status: 500, body: {} }], ["ağ hatası", new Error("https://x/?t=GIZLI-TOKEN")]] as [string, Reply][])("yazma %s olsa da bir kez gönderilir", async (_n, reply) => {
    for (const make of [
      (d: object) => createMetaAdapter(cfg, d),
      (d: object) => createTiktokAdapter({ accessToken: "GIZLI-TOKEN", appId: "1", appSecret: "GIZLI-APP" }, d),
    ]) {
      const f = fake(() => reply);
      const e = await caught(make(f.deps).setCampaignStatus("1", "2", "paused"));
      expect(f.calls).toHaveLength(1);
      expect(String(e) + e.stack + JSON.stringify(e)).not.toContain("GIZLI");
    }
    const g = fake((c) => (c.url.host.startsWith("oauth2") ? { body: { access_token: "a", expires_in: 3600 } } : reply));
    await caught(createGoogleAdapter({ clientId: "c", clientSecret: "s", refreshToken: "r" }, g.deps).setCampaignStatus("1", "2", "paused"));
    expect(g.calls.filter((c) => c.url.pathname.endsWith(":mutate"))).toHaveLength(1);
  });
});

describe("Meta", () => {
  const cfg = { accessToken: "GIZLI-TOKEN", appSecret: "GIZLI-APP" };
  test("sayfalama imleçle yapılır; token adreste değil başlıktadır", async () => {
    const f = fake((c) => (c.url.searchParams.get("after") === "B"
      ? { body: { data: [{ account_id: "2", name: "İki", currency: "EUR", timezone_name: "Europe/Berlin" }], paging: { cursors: { after: "C" } } } }
      : { body: { data: [{ account_id: "1", name: "Bir", currency: "TRY", timezone_name: "Europe/Istanbul" }], paging: { cursors: { after: "B" }, next: "https://evil.example/?access_token=GIZLI-TOKEN" } } }));
    expect((await createMetaAdapter(cfg, f.deps).listAccounts()).map((a) => a.externalId)).toEqual(["1", "2"]);
    for (const c of f.calls) {
      expect(c.url.host).toBe("graph.facebook.com");
      expect(c.url.pathname).toMatch(/^\/v27\.0\//);
      expect(c.url.href).not.toContain("GIZLI");
      expect(c.headers.Authorization).toBe("Bearer GIZLI-TOKEN");
      expect(c.url.searchParams.get("appsecret_proof")).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  test.each([["TRY", "15050", 150_500_000], ["JPY", "1500", 1_500_000_000]])("bütçe alt birimi: %s", async (currency, raw, micros) => {
    const f = fake((c) => (c.method === "POST" ? { body: { success: true } } : c.url.pathname.endsWith("/campaigns")
      ? { body: { data: [{ id: "77", name: "K", status: "ACTIVE", daily_budget: raw }, { id: "78", name: "Set bütçeli", status: "PAUSED" }, { id: "79", status: "ARCHIVED" }] } }
      : { body: { currency, daily_budget: raw } }));
    const a = createMetaAdapter(cfg, f.deps);
    const list = await a.fetchCampaigns("1");
    expect(list.map((c) => [c.status, c.dailyBudgetMicros])).toEqual([["active", micros], ["paused", null], ["removed", null]]);
    await a.setDailyBudget("1", list[0]!, micros);
    expect(new URLSearchParams(f.calls.at(-1)!.body).get("daily_budget")).toBe(raw);
  });

  test("bütçe reklam setine taşınmışsa yazılmaz", async () => {
    const f = fake(() => ({ body: { currency: "TRY" } }));
    await expect(createMetaAdapter(cfg, f.deps).setDailyBudget("1", campaign, 1e8)).rejects.toThrow("bütçe buradan değiştirilemez");
    expect(f.calls.every((c) => c.method === "GET")).toBe(true);
  });

  test("dönüşümler çakışan türlerden bir kez sayılır", async () => {
    const f = fake(() => ({ body: { data: [{ campaign_id: "7", date_start: "2026-12-01", impressions: "100", clicks: "9", spend: "12.34",
      actions: [{ action_type: "omni_purchase", value: "3" }, { action_type: "purchase", value: "3" }, { action_type: "lead", value: "2" }, { action_type: "link_click", value: "9" }],
      action_values: [{ action_type: "purchase", value: "450.5" }] }] } }));
    expect(await createMetaAdapter(cfg, f.deps).fetchDaily("1", range)).toEqual([{ campaignExternalId: "7", date: "2026-12-01", impressions: 100, clicks: 9, costMicros: 12_340_000, conversions: 5, conversionValue: 450.5 }]);
  });

  test("bölgede dönüşüm null, ülkede sayıdır; aynı ile düşen satırlar toplanır", async () => {
    const row = (x: object) => ({ date_start: "2026-12-01", impressions: "10", clicks: "1", spend: "1", ...x });
    const f = fake((c) => ({ body: { data: c.url.searchParams.get("breakdowns") === "country" ? [row({ country: "TR" })] : [row({ region: "Istanbul Province" }), row({ region: "İstanbul" }), row({ region: "Bavaria" })] } }));
    const r = await createMetaAdapter(cfg, f.deps).fetchGeo("1", range);
    expect(r.map((x) => [x.level, x.code, x.impressions, x.conversions])).toEqual([["country", "TR", 10, 0], ["region", "TR-34", 20, null], ["region", "?:Bavaria", 10, null]]);
  });

  test("süresi dolan token auth hatasıdır; 400 ile gelen istek sınırı yeniden denenir", async () => {
    const f = fake(() => ({ status: 400, body: { error: { code: 190, error_subcode: 463, message: "GIZLI-TOKEN expired" } } }));
    const e = await caught(createMetaAdapter(cfg, f.deps).listAccounts());
    expect(e).toMatchObject({ kind: "auth", code: "190/463" });
    expect(String(e)).not.toContain("GIZLI");
    const r = fake((_c, n) => (n === 1 ? { status: 400, body: { error: { code: 80004 } } } : { body: { data: [] } }));
    await createMetaAdapter(cfg, r.deps).listAccounts();
    expect(r.calls).toHaveLength(2);
  });
});

describe("TikTok", () => {
  const cfg = { accessToken: "GIZLI-TOKEN", appId: "1", appSecret: "GIZLI-APP" };
  const ok = (data: unknown) => ({ body: { code: 0, message: "OK", data } });
  const page = (list: unknown[], p = 1, total_page = 1) => ok({ list, page_info: { page: p, total_page } });

  test("HTTP 200 içindeki code != 0 hatadır", async () => {
    const f = fake(() => ({ body: { code: 40105, message: "GIZLI-TOKEN invalid" } }));
    const e = await caught(createTiktokAdapter(cfg, f.deps).fetchCampaigns("1"));
    expect(e).toMatchObject({ kind: "auth", code: "40105" });
    expect(String(e)).not.toContain("GIZLI");
  });

  test("sayfalama ve durum/bütçe çevirisi", async () => {
    const f = fake((c) => {
      const p = Number(c.url.searchParams.get("page"));
      return page([{ campaign_id: String(p), campaign_name: `K${p}`, operation_status: p === 1 ? "ENABLE" : "DISABLE", budget: 150.5, budget_mode: p === 1 ? "BUDGET_MODE_DAY" : "BUDGET_MODE_INFINITE" }], p, 2);
    });
    expect((await createTiktokAdapter(cfg, f.deps).fetchCampaigns("1")).map((c) => [c.externalId, c.status, c.dailyBudgetMicros])).toEqual([["1", "active", 150_500_000], ["2", "paused", null]]);
    expect(f.calls).toHaveLength(2);
    expect(f.calls[0]!.headers["Access-Token"]).toBe("GIZLI-TOKEN");
  });

  test("metin sayılar okunur, 30 günü aşan aralık bölünür, reddedilen metrik atlanır", async () => {
    const f = fake((c) => (c.url.searchParams.get("metrics")!.includes("complete_payment") ? { body: { code: 40002 } }
      : page([{ dimensions: { campaign_id: "5", stat_time_day: `${c.url.searchParams.get("start_date")} 00:00:00` }, metrics: { spend: "10.5", impressions: "1000", clicks: "20", conversion: "-" } }])));
    const r = await createTiktokAdapter(cfg, f.deps).fetchDaily("1", { from: "2026-11-01", to: "2026-12-10" });
    expect(r).toHaveLength(2);
    expect(r[0]).toEqual({ campaignExternalId: "5", date: "2026-11-01", impressions: 1000, clicks: 20, costMicros: 10_500_000, conversions: 0, conversionValue: 0 });
    expect(r[1]!.date).toBe("2026-12-01");
  });

  test("il kimlikleri ada çevrilir; adı bulunmayan kimlik atılmaz", async () => {
    const row = (d: object) => ({ dimensions: { stat_time_day: "2026-12-01 00:00:00", ...d }, metrics: { spend: "1", impressions: "10", clicks: "1", conversion: "2" } });
    const f = fake((c) => {
      if (c.url.pathname.includes("tool/region")) return ok({ region_info: [{ location_id: "745042", name: "Istanbul", region_code: "TR" }] });
      return page(c.url.searchParams.get("dimensions")!.includes("country_code") ? [row({ country_code: "TR" })] : [row({ province_id: "745042" }), row({ province_id: "999" })]);
    });
    const r = await createTiktokAdapter(cfg, f.deps).fetchGeo("1", range);
    expect(r.map((x) => [x.level, x.code, x.conversions])).toEqual([["country", "TR", 2], ["region", "TR-34", 2], ["region", "?:999", 2]]);
  });
});

test("tarih yardımcıları", () => {
  expect(isIsoDate("2026-02-30")).toBe(false);
  expect(chunkRange({ from: "2026-01-01", to: "2026-03-05" }, 30)).toEqual([{ from: "2026-01-01", to: "2026-01-30" }, { from: "2026-01-31", to: "2026-03-01" }, { from: "2026-03-02", to: "2026-03-05" }]);
  expect(dateIn("Europe/Istanbul", new Date("2026-12-23T22:30:00Z"))).toBe("2026-12-24");
  expect(dateIn("Yok/Boyle", new Date("2026-12-23T22:30:00Z"))).toBe("2026-12-24");
});

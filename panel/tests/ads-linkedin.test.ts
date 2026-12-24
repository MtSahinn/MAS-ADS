import { describe, expect, test } from "vitest";
import { countryOf, regionOf } from "@/lib/ads/countries";
import type { AdsApiError } from "@/lib/ads/errors";
import type { FetchLike } from "@/lib/ads/http";
import { createLinkedinAdapter } from "@/lib/ads/linkedin";
import type { RemoteCampaign } from "@/lib/contracts";

const TOKEN = "GIZLI-LINKEDIN-TOKEN";
type Reply = { status?: number; body: unknown };
function linkedin(handler: (url: string, n: number) => Reply) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch: FetchLike = async (url, init = {}) => {
    calls.push({ url, init });
    const r = handler(url, calls.length);
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  };
  return { calls, adapter: createLinkedinAdapter({ accessToken: TOKEN }, { fetch, sleep: async () => {} }) };
}
const caught = async (p: Promise<unknown>) => p.then(() => { throw new Error("hata bekleniyordu"); }, (e: unknown) => e as AdsApiError);
const day = (d: number, month = 12) => ({ start: { year: 2026, month, day: d }, end: { year: 2026, month, day: d } });
const range = { from: "2026-12-01", to: "2026-12-10" };

describe("LinkedIn", () => {
  test("hesaplar: sürüm başlıkları gider, sayfalar izlenir, silinen hesap gelmez", async () => {
    const x = linkedin((_u, n) => ({ body: n === 1
      ? { elements: [{ id: 507404993, name: "Şirket", currency: "EUR", status: "ACTIVE" }, { id: 2, name: "Eski", currency: "EUR", status: "REMOVED" }], metadata: { nextPageToken: "a+b=" } }
      : { elements: [{ id: 3, name: "İkinci", currency: "USD", status: "ACTIVE" }] } }));
    expect(await x.adapter.listAccounts()).toEqual([
      { externalId: "507404993", name: "Şirket", currency: "EUR", timezone: "UTC" }, { externalId: "3", name: "İkinci", currency: "USD", timezone: "UTC" },
    ]);
    expect(x.calls.map((c) => c.url)).toEqual(["https://api.linkedin.com/rest/adAccounts?q=search&pageSize=100", "https://api.linkedin.com/rest/adAccounts?q=search&pageSize=100&pageToken=a%2Bb%3D"]);
    expect(x.calls[0]!.init.headers).toEqual({ Authorization: `Bearer ${TOKEN}`, "Linkedin-Version": "202611", "X-Restli-Protocol-Version": "2.0.0" });
    expect(x.calls[0]!.init.redirect).toBe("error");
  });

  test("kampanyalar: durum ve bütçe; günlük bütçe yoksa null", async () => {
    const x = linkedin(() => ({ body: { elements: [
      { id: 1, name: "A", status: "ACTIVE", objectiveType: "LEAD_GENERATION", dailyBudget: { amount: "18.50", currencyCode: "EUR" } },
      { id: 2, name: "B", status: "COMPLETED" }, { id: 3, name: "C", status: "ARCHIVED" },
    ] } }));
    expect((await x.adapter.fetchCampaigns("12")).map((c) => [c.externalId, c.status, c.dailyBudgetMicros, c.objective])).toEqual([["1", "active", 18_500_000, "LEAD_GENERATION"], ["2", "paused", null, null], ["3", "removed", null, null]]);
    expect(x.calls[0]!.url).toContain("/rest/adAccounts/12/adCampaigns?q=search&search=(status:(values:List(ACTIVE,PAUSED,");
  });

  test("günlük rapor: Rest.li ayraçları kodlanmaz, URN kodlanır, tutar metinden mikroya çevrilir", async () => {
    const x = linkedin(() => ({ body: { elements: [
      { dateRange: day(1), pivotValues: ["urn:li:sponsoredCampaign:77"], impressions: 165, clicks: 11, costInLocalCurrency: "19.91833", externalWebsiteConversions: 2, oneClickLeads: 3, conversionValueInLocalCurrency: "40.5" },
      { dateRange: day(9), pivotValues: ["urn:li:sponsoredCampaign:77"], impressions: 6, costInLocalCurrency: "0.0" },
    ] } }));
    expect(await x.adapter.fetchDaily("123", range)).toEqual([
      { campaignExternalId: "77", date: "2026-12-01", impressions: 165, clicks: 11, costMicros: 19_918_330, conversions: 5, conversionValue: 40.5 },
      { campaignExternalId: "77", date: "2026-12-09", impressions: 6, clicks: 0, costMicros: 0, conversions: 0, conversionValue: 0 },
    ]);
    expect(x.calls[0]!.url).toBe("https://api.linkedin.com/rest/adAnalytics?q=analytics&pivot=CAMPAIGN&timeGranularity=DAILY&dateRange=(start:(year:2026,month:12,day:1),end:(year:2026,month:12,day:10))"
      + "&accounts=List(urn%3Ali%3AsponsoredAccount%3A123)&fields=dateRange,pivotValues,impressions,clicks,costInLocalCurrency,externalWebsiteConversions,oneClickLeads,conversionValueInLocalCurrency");
    // fetch'in URL çözümleyicisi ayraçları değiştirmemeli.
    expect(new URL(x.calls[0]!.url).href).toBe(x.calls[0]!.url);
  });

  test("uzun aralık 30 günlük parçalara, 15.000 satıra dayanan parça ikiye bölünür", async () => {
    const x = linkedin(() => ({ body: { elements: [] } }));
    await x.adapter.fetchDaily("1", { from: "2026-08-01", to: "2026-09-30" });
    expect(x.calls).toHaveLength(3);

    const full = Array.from({ length: 15_000 }, () => ({ dateRange: day(1), pivotValues: ["urn:li:sponsoredCampaign:1"], impressions: 1 }));
    const y = linkedin((_u, n) => ({ body: { elements: n === 1 ? full : [] } }));
    expect(await y.adapter.fetchDaily("1", range)).toEqual([]);
    expect(y.calls.slice(1).map((c) => /dateRange=(.+?)&/.exec(c.url)![1])).toEqual([
      "(start:(year:2026,month:12,day:1),end:(year:2026,month:12,day:5))", "(start:(year:2026,month:12,day:6),end:(year:2026,month:12,day:10))",
    ]);
  });

  test("konum: adlar koda çevrilir, bilinmeyen atılmaz, gelmeyen dönüşüm null kalır", async () => {
    const row = (id: number, extra: object) => ({ dateRange: day(1), pivotValues: [`urn:li:geo:${id}`], impressions: 10, clicks: 1, costInLocalCurrency: "1", ...extra });
    const x = linkedin((u) => {
      if (u.includes("/v2/geo?")) {
        return { body: { results: Object.fromEntries([[1, "Netherlands"], [2, "South Holland, Netherlands"], [3, "Rotterdam, South Holland, Netherlands"], [4, "Istanbul, Türkiye"]]
          .map(([id, value]) => [id, { defaultLocalizedName: { value } }])) } };
      }
      return { body: { elements: u.includes("MEMBER_COUNTRY_V2") ? [row(1, { externalWebsiteConversions: 0 }), row(9, {})] : [row(2, { oneClickLeads: 1 }), row(3, {}), row(4, {})] } };
    });
    expect((await x.adapter.fetchGeo("1", range)).map((g) => [g.level, g.code, g.impressions, g.conversions])).toEqual([
      ["country", "NL", 10, 0], ["country", "?:Bilinmeyen", 10, null], ["region", "NL-ZH", 20, 1], ["region", "TR-34", 10, null],
    ]);
    expect(x.calls.at(-1)!.url).toBe("https://api.linkedin.com/v2/geo?ids=List(1,9,2,3,4)&locale=(language:en,country:US)");
  });

  test("konum kırılımı reddedilirse boş döner; yetki hatası gizlenmez", async () => {
    expect(await linkedin(() => ({ status: 400, body: { status: 400, code: "INVALID_VALUE_FOR_FIELD" } })).adapter.fetchGeo("1", range)).toEqual([]);
    expect((await caught(linkedin(() => ({ status: 401, body: {} })).adapter.fetchGeo("1", range))).kind).toBe("auth");
  });

  test("hatalar türüne göre ayrılır; 429 yeniden denenir; token ve ham metin sızmaz", async () => {
    for (const [status, kind, tries] of [[401, "auth", 1], [403, "permission", 1], [400, "invalid", 1], [426, "invalid", 1], [429, "rate", 4], [500, "temporary", 4]] as const) {
      const x = linkedin(() => ({ status, body: { status, serviceErrorCode: 65600, message: `Invalid token ${TOKEN}` } }));
      const e = await caught(x.adapter.listAccounts());
      expect([e.kind, x.calls.length]).toEqual([kind, tries]);
      expect(`${e.message} ${JSON.stringify(e)}`).not.toContain(TOKEN);
      expect(e.message).toContain("65600");
    }
    expect((await caught(linkedin(() => ({ body: { elements: "x" } })).adapter.fetchDaily("1", range))).kind).toBe("unexpected");
  });

  test("salt okunur: değişiklik hiçbir istek göndermeden reddedilir; bozuk kimlik URL'ye girmez", async () => {
    const x = linkedin(() => ({ body: {} }));
    expect((await caught(x.adapter.setCampaignStatus("1", "2", "paused"))).message).toContain("bu platformda değişiklik panelden yapılmıyor");
    expect((await caught(x.adapter.setDailyBudget("1", {} as RemoteCampaign, 1))).message).toContain("bu platformda değişiklik panelden yapılmıyor");
    await caught(x.adapter.fetchDaily("1)&x=(", range));
    await caught(x.adapter.fetchCampaigns("../me"));
    expect(x.calls).toHaveLength(0);
  });
});

test("ülke ve bölge adları", () => {
  for (const [raw, code] of [["Netherlands", "NL"], ["The Netherlands", "NL"], ["Turkey", "TR"], ["Türkiye", "TR"], ["Hollanda", "NL"], ["NL", "NL"], ["United Kingdom", "GB"], ["Germany", "DE"], ["Russia", "RU"], ["Atlantis", "?:Atlantis"]]) expect(countryOf(raw).code, raw).toBe(code);
  for (const [raw, code] of [["Utrecht, Utrecht, Netherlands", "NL-UT"], ["North Holland, Netherlands", "NL-NH"], ["Amsterdam Area", "?:Amsterdam Area"], ["Limburg, Belgium", "?BE"]]) {
    const got = regionOf(raw).code;
    if (code === "?BE") expect(got.startsWith("?"), raw).toBe(true); else expect(got, raw).toBe(code);
  }
});

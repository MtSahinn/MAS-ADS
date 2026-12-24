import { describe, expect, test } from "vitest";
import { createChatgptAdapter } from "@/lib/ads/chatgpt";
import type { AdsApiError } from "@/lib/ads/errors";
import type { FetchLike } from "@/lib/ads/http";
import type { RemoteCampaign } from "@/lib/contracts";

const KEY = "GIZLI-OPENAI-ANAHTARI";
type Reply = { status?: number; body: unknown };
function chatgpt(handler: (url: URL, n: number) => Reply) {
  const calls: { url: URL; init: RequestInit }[] = [];
  const fetch: FetchLike = async (url, init = {}) => {
    calls.push({ url: new URL(url), init });
    const r = handler(new URL(url), calls.length);
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  };
  return { calls, adapter: createChatgptAdapter({ apiKey: KEY }, { fetch, sleep: async () => {} }) };
}
const caught = async (p: Promise<unknown>) => p.then(() => { throw new Error("hata bekleniyordu"); }, (e: unknown) => e as AdsApiError);
const range = { from: "2026-12-01", to: "2026-12-10" };
const page = (data: unknown[], last?: string) => ({ body: { object: "list", data, first_id: null, last_id: last ?? null, has_more: !!last } });

describe("ChatGPT Ads", () => {
  test("hesap: anahtar yalnızca başlıkta gider", async () => {
    const x = chatgpt(() => ({ body: { id: "adacct_123", name: "Acme LLC", account_name: "Acme NL", currency_code: "EUR", timezone: "Europe/Amsterdam" } }));
    expect(await x.adapter.listAccounts()).toEqual([{ externalId: "adacct_123", name: "Acme NL", currency: "EUR", timezone: "Europe/Amsterdam" }]);
    expect(x.calls[0]!.url.href).toBe("https://api.ads.openai.com/v1/ad_account");
    expect(x.calls[0]!.init.headers).toEqual({ Authorization: `Bearer ${KEY}` });
  });

  test("kampanyalar: after imleciyle sayfalanır; günlük sınırı olmayanın bütçesi null", async () => {
    const x = chatgpt((_u, n) => (n === 1
      ? page([{ id: "cmpn_1", name: "A", status: "active", objective: "traffic", budget: { daily_spend_limit_micros: 25_000_000 } }], "cmpn_1")
      : page([{ id: "cmpn_2", name: "B", status: "archived", budget: { lifetime_spend_limit_micros: 9 } }, { id: "cmpn_3", name: "C", status: "paused", budget: {} }])));
    expect((await x.adapter.fetchCampaigns("adacct_1")).map((c) => [c.externalId, c.status, c.dailyBudgetMicros])).toEqual([["cmpn_1", "active", 25_000_000], ["cmpn_2", "removed", null], ["cmpn_3", "paused", null]]);
    expect(x.calls.map((c) => c.url.searchParams.get("after"))).toEqual([null, "cmpn_1"]);
  });

  test("günlük rapor: parametreler belgeye uyar, ana birim mikroya çevrilir", async () => {
    const x = chatgpt(() => page([
      { campaign_id: "cmpn_1", readable_time: "2026-12-01", impressions: 100, clicks: 4, spend: 18.42, conversions: 2, order_created_attributed_sales: 99.5 },
      { campaign_id: "cmpn_1", readable_time: "2026-12-02", impressions: 7, clicks: 0, spend: null, conversions: null, order_created_attributed_sales: null },
    ]));
    expect(await x.adapter.fetchDaily("adacct_1", range)).toEqual([
      { campaignExternalId: "cmpn_1", date: "2026-12-01", impressions: 100, clicks: 4, costMicros: 18_420_000, conversions: 2, conversionValue: 99.5 },
      { campaignExternalId: "cmpn_1", date: "2026-12-02", impressions: 7, clicks: 0, costMicros: 0, conversions: 0, conversionValue: 0 },
    ]);
    const q = x.calls[0]!.url.searchParams;
    expect(x.calls[0]!.url.pathname).toBe("/v1/ad_account/insights");
    expect([q.get("aggregation_level"), q.get("time_granularity"), q.getAll("segments[]")]).toEqual(["campaign", "daily", []]);
    expect(q.getAll("time_ranges[]").map((t) => JSON.parse(t))).toEqual([{ type: "date_range", since: "2026-12-01", until: "2026-12-10" }]);
    expect(q.getAll("fields[]")).toEqual(["campaign_id", "campaign_name", "readable_time", "impressions", "clicks", "spend", "conversions", "order_created_attributed_sales"]);
  });

  test("ülke kırılımı: dönüşüm 0 değil null; il satırı üretilmez", async () => {
    const x = chatgpt(() => page([
      { readable_time: "2026-12-01", country_name: "Netherlands", country_impressions: 50, country_clicks: 2, country_spend: 3.5 },
      { readable_time: "2026-12-01", country_name: "TR", country_impressions: 5, country_clicks: 0, country_spend: 0 },
      { readable_time: "2026-12-01", country_name: null, country_impressions: 1 },
    ]));
    expect((await x.adapter.fetchGeo("adacct_1", range)).map((g) => [g.level, g.code, g.impressions, g.costMicros, g.conversions])).toEqual([
      ["country", "NL", 50, 3_500_000, null], ["country", "TR", 5, 0, null], ["country", "?:Bilinmeyen", 1, 0, null],
    ]);
    expect(x.calls[0]!.url.searchParams.getAll("segments[]")).toEqual(["country"]);
  });

  test("ülke kırılımı kapalıysa boş döner; anahtar hatası gizlenmez", async () => {
    expect(await chatgpt(() => ({ status: 400, body: { error: { code: "invalid_segment" } } })).adapter.fetchGeo("a", range)).toEqual([]);
    expect((await caught(chatgpt(() => ({ status: 401, body: {} })).adapter.fetchGeo("a", range))).kind).toBe("auth");
  });

  test("hatalar türüne göre ayrılır; 429 yeniden denenir; anahtar sızmaz", async () => {
    for (const [status, kind, tries] of [[401, "auth", 1], [403, "permission", 1], [400, "invalid", 1], [429, "rate", 4], [503, "temporary", 4]] as const) {
      const x = chatgpt(() => ({ status, body: { error: { code: "invalid_api_key", message: `Incorrect API key ${KEY}` } } }));
      const e = await caught(x.adapter.listAccounts());
      expect([e.kind, x.calls.length]).toEqual([kind, tries]);
      expect(e.message).toContain("INVALID_API_KEY");
      expect(`${e.message} ${JSON.stringify(e)}`).not.toContain(KEY);
    }
    const leaky = await caught(chatgpt(() => ({ status: 401, body: { error: { code: KEY } } })).adapter.listAccounts());
    expect(`${leaky.message} ${leaky.code}`).not.toContain(KEY);
    expect((await caught(chatgpt(() => ({ body: { has_more: true, data: [], last_id: null } })).adapter.fetchDaily("a", range))).kind).toBe("unexpected");
  });

  test("salt okunur: değişiklik hiçbir istek göndermeden reddedilir", async () => {
    const x = chatgpt(() => ({ body: {} }));
    expect((await caught(x.adapter.setCampaignStatus("a", "b", "active"))).message).toContain("bu platformda değişiklik panelden yapılmıyor");
    expect((await caught(x.adapter.setDailyBudget("a", {} as RemoteCampaign, 1))).message).toContain("bu platformda değişiklik panelden yapılmıyor");
    expect(x.calls).toHaveLength(0);
  });
});

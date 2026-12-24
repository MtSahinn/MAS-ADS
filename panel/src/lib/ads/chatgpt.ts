import type { AdPlatformAdapter, DateRange, RemoteAccount, RemoteCampaign, RemoteDaily, RemoteGeo } from "@/lib/contracts";
import { countryOf } from "./countries";
import { chunkRange } from "./dates";
import { AdsApiError } from "./errors";
import { kindOfStatus, requestJson, type HttpDeps } from "./http";
import { int, num, numOrNull, obj, str, toMicros, type Obj } from "./parse";
import { mergeGeo } from "./regions";

/**
 * ChatGPT Ads (OpenAI Advertiser API). Uçlar ve alanlar resmî OpenAPI belgesinden alındı.
 * Doğrulanamadı: gerçek anahtarla hiç denenmedi. Panelde salt okunurdur.
 * Anahtar tek bir reklam hesabına aittir; hesap kimliği bu yüzden isteklerde geçmez.
 */
export const CHATGPT_BASE = "https://api.ads.openai.com/v1";
const P = "ai";
export type ChatgptConfig = { apiKey: string };

export function chatgptError(status: number, body: unknown): AdsApiError | null {
  if (status < 400) return null;
  const code = str(obj(obj(body).error).code);
  return new AdsApiError(P, kindOfStatus(status), code && /^[a-z_]{3,60}$/.test(code) ? code.toUpperCase() : null, status);
}
const readOnly = () => new AdsApiError(P, "invalid", null, null, "yalnızca okunur: bu platformda değişiklik panelden yapılmıyor. Değişikliği ChatGPT Ads Manager'da yapın.");

export function createChatgptAdapter(cfg: ChatgptConfig, deps: HttpDeps = {}): AdPlatformAdapter {
  const headers = { Authorization: `Bearer ${cfg.apiKey}` };
  const get = async (path: string, params: [string, string][] = []) =>
    obj(await requestJson({ platform: P, url: `${CHATGPT_BASE}/${path}${params.length ? `?${new URLSearchParams(params)}` : ""}`, headers, mode: "read", toError: chatgptError }, deps));

  async function getAll(path: string, params: [string, string][]): Promise<Obj[]> {
    const out: Obj[] = [];
    let after: string | null = null;
    for (let page = 0; page < 2000; page++) {
      const body: Obj = await get(path, after ? [...params, ["after", after]] : params);
      if (!Array.isArray(body.data)) throw new AdsApiError(P, "unexpected");
      out.push(...body.data.map(obj));
      if (body.has_more !== true) return out;
      const next = str(body.last_id);
      if (!next || next === after) throw new AdsApiError(P, "unexpected");
      after = next;
    }
    throw new AdsApiError(P, "unexpected");
  }

  async function insights(range: DateRange, level: string, fields: string[], segment?: string): Promise<Obj[]> {
    const out: Obj[] = [];
    for (const part of chunkRange(range, 30)) {
      out.push(...await getAll("ad_account/insights", [
        ["aggregation_level", level], ["time_granularity", "daily"], ["limit", "2000"],
        // Saat dilimi yazılmaz: belgeye göre hesabın saat dilimi kullanılır, dönüşümler de tam hesap günü ister. "until" dahildir.
        ["time_ranges[]", JSON.stringify({ type: "date_range", since: part.from, until: part.to })],
        ...(segment ? [["segments[]", segment] as [string, string]] : []),
        ...fields.map((f): [string, string] => ["fields[]", f]),
      ]));
    }
    return out;
  }
  const dateOf = (r: Obj) => {
    const date = str(r.readable_time)?.slice(0, 10);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new AdsApiError(P, "unexpected");
    return date;
  };

  return {
    platform: P,

    async listAccounts() {
      const a = await get("ad_account"), id = str(a.id);
      if (!id) throw new AdsApiError(P, "unexpected");
      return [{ externalId: id, name: str(a.account_name) ?? str(a.name) ?? id, currency: str(a.currency_code) ?? "", timezone: str(a.timezone) ?? "UTC" } satisfies RemoteAccount];
    },

    async fetchCampaigns() {
      return (await getAll("campaigns", [["limit", "500"]])).map((r): RemoteCampaign => {
        const id = str(r.id);
        if (!id) throw new AdsApiError(P, "unexpected");
        return {
          externalId: id, name: str(r.name) ?? id, objective: str(r.objective),
          // Doğrulanamadı: durumların tam listesi. active, paused ve archived belgelenmiş; diğerleri yayında değil sayılır.
          status: r.status === "active" ? "active" : r.status === "archived" ? "removed" : "paused",
          dailyBudgetMicros: numOrNull(P, obj(r.budget).daily_spend_limit_micros) || null, budgetExternalId: null, budgetShared: false,
        };
      });
    },

    async fetchDaily(_accountId, range) {
      const rows = await insights(range, "campaign", ["campaign_id", "campaign_name", "readable_time", "impressions", "clicks", "spend", "conversions", "order_created_attributed_sales"]);
      return rows.map((r): RemoteDaily => {
        const id = str(r.campaign_id);
        if (!id) throw new AdsApiError(P, "unexpected");
        // null "henüz bilinmiyor" demektir (harcama ve dönüşüm geriden gelir). Tablo kampanya gününde null tutmaz; 0 yazılır, sonraki senkron düzeltir.
        return {
          campaignExternalId: id, date: dateOf(r), impressions: int(P, r.impressions), clicks: int(P, r.clicks), costMicros: toMicros(P, r.spend),
          conversions: num(P, r.conversions), conversionValue: num(P, r.order_created_attributed_sales),
        };
      });
    },

    /** Yalnızca ülke: il verisi yok, ülke kırılımında dönüşüm alanı da belgelenmemiş (null). */
    async fetchGeo(_accountId, range) {
      let rows: Obj[];
      try {
        rows = await insights(range, "ad_account", ["readable_time", "country.name", "country.impressions", "country.clicks", "country.spend"], "country");
      } catch (e) {
        // Ülke kırılımı her hesapta açık olmayabilir; asıl rapor yine de alınır.
        if (e instanceof AdsApiError && (e.kind === "invalid" || e.kind === "permission")) return [];
        throw e;
      }
      // Doğrulanamadı: country_name'in ad mı kod mu olduğu; ikisi de tanınır.
      return mergeGeo(rows.map((r): RemoteGeo => ({
        level: "country", ...countryOf(str(r.country_name)), date: dateOf(r),
        impressions: int(P, r.country_impressions), clicks: int(P, r.country_clicks), costMicros: toMicros(P, r.country_spend), conversions: null,
      })));
    },

    async setCampaignStatus() { throw readOnly(); },
    async setDailyBudget() { throw readOnly(); },
  };
}

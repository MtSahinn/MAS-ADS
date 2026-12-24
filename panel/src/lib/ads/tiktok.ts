import type { AdPlatformAdapter, DateRange, RemoteAccount, RemoteCampaign, RemoteDaily, RemoteGeo } from "@/lib/contracts";
import { chunkRange } from "./dates";
import { AdsApiError } from "./errors";
import { kindOfStatus, requestJson, withQuery, type HttpDeps } from "./http";
import { arr, int, num, numOrNull, numericId, obj, str, toMicros, type Obj } from "./parse";
import { mergeGeo, normalizeCountry, normalizeRegion, type Place } from "./regions";

/**
 * TikTok Business API v1.3. Uçlar ve istek alanları resmî SDK deposundan doğrulandı.
 * "Doğrulanamadı" notları: resmî portal sayfaları okunamadığı için gerçek hesap yanıtıyla denenmesi gereken yerler.
 */
export const TIKTOK_BASE = "https://business-api.tiktok.com/open_api/v1.3";
const P = "tiktok";
export type TiktokConfig = { accessToken: string; appId: string; appSecret: string };

/** HTTP 200 olsa da code != 0 hatadır. Doğrulanamadı: kodların tam listesi. */
export function tiktokError(status: number, body: unknown): AdsApiError | null {
  const b = obj(body);
  if (b.code === undefined || b.code === 0) return status >= 400 ? new AdsApiError(P, kindOfStatus(status), null, status) : null;
  const code = Number(b.code);
  const kind = [40102, 40104, 40105].includes(code) ? "auth"
    : code === 40001 ? "permission"
      : code === 40100 || code === 40016 || status === 429 ? "rate"
        : code >= 50000 ? "temporary" : "invalid";
  return new AdsApiError(P, kind, str(b.code), status);
}

export function createTiktokAdapter(cfg: TiktokConfig, deps: HttpDeps = {}): AdPlatformAdapter {
  const headers = { "Access-Token": cfg.accessToken };
  const get = async (path: string, params: Record<string, string>) => {
    const body = obj(await requestJson({ platform: P, url: withQuery(`${TIKTOK_BASE}/${path}/`, params), headers, mode: "read", toError: tiktokError }, deps));
    if (body.code !== 0) throw new AdsApiError(P, "unexpected");
    return obj(body.data);
  };
  async function getAll(path: string, params: Record<string, string>, size: number): Promise<Obj[]> {
    const out: Obj[] = [];
    for (let page = 1; page <= 2000; page++) {
      const data = await get(path, { ...params, page: String(page), page_size: String(size) });
      if (!Array.isArray(data.list)) throw new AdsApiError(P, "unexpected");
      out.push(...data.list.map(obj));
      if (page >= num(P, obj(data.page_info).total_page)) return out;
    }
    throw new AdsApiError(P, "unexpected");
  }
  async function post(path: string, body: Obj) {
    const res = obj(await requestJson({
      platform: P, url: `${TIKTOK_BASE}/${path}/`, method: "POST", mode: "write", toError: tiktokError,
      headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body),
    }, deps));
    if (res.code !== 0) throw new AdsApiError(P, "uncertain");
  }

  /** Doğrulanamadı: gün kırılımında en uzun aralığın 30 gün, sayfa boyunun en çok 1000 olduğu varsayılır. */
  async function report(accountId: string, range: DateRange, params: Record<string, string>, dimensions: string[], metrics: string[]) {
    const out: { d: Obj; m: Obj }[] = [];
    for (const part of chunkRange(range, 30)) {
      const rows = await getAll("report/integrated/get", {
        advertiser_id: numericId(P, accountId), service_type: "AUCTION", ...params,
        dimensions: JSON.stringify([...dimensions, "stat_time_day"]), metrics: JSON.stringify(metrics),
        start_date: part.from, end_date: part.to,
      }, 1000);
      out.push(...rows.map((r) => ({ d: obj(r.dimensions), m: obj(r.metrics) })));
    }
    return out;
  }
  const base = ({ d, m }: { d: Obj; m: Obj }) => {
    const date = str(d.stat_time_day)?.slice(0, 10); // "2026-12-01 00:00:00"
    if (!date) throw new AdsApiError(P, "unexpected");
    return { date, impressions: int(P, m.impressions), clicks: int(P, m.clicks), costMicros: toMicros(P, m.spend) };
  };
  /** Doğrulanmamış bir metrik reddedilirse rapor onsuz alınır; ana veriler kaybolmaz. */
  async function withOptional<T>(first: () => Promise<T>, fallback: () => Promise<T>): Promise<T> {
    try { return await first(); } catch (e) {
      if (e instanceof AdsApiError && e.kind === "invalid") return fallback();
      throw e;
    }
  }

  /** province_id → ad. Doğrulanamadı: yanıt alan adları (region_info / location_id / region_code). */
  async function provinces(accountId: string): Promise<Map<string, { name: string; country: string | null }>> {
    let data: Obj;
    try {
      data = await get("tool/region", {
        advertiser_id: numericId(P, accountId), placements: JSON.stringify(["PLACEMENT_TIKTOK"]), objective_type: "TRAFFIC", level_range: "TO_PROVINCE",
      });
    } catch (e) {
      // Ad listesi reddedilirse veriler kimlikle "eşleşmeyen" olarak kalır; geçici hatada ise senkron yeniden denenir.
      if (e instanceof AdsApiError && (e.kind === "invalid" || e.kind === "permission")) return new Map();
      throw e;
    }
    const list = [data.region_info, data.region_list, data.list].find(Array.isArray) ?? [];
    return new Map(arr(list).map(obj).flatMap((r) => {
      const id = str(r.location_id) ?? str(r.region_id), name = str(r.name) ?? str(r.region_name);
      return id && name ? [[id, { name, country: str(r.region_code) ?? str(r.country_code) }] as const] : [];
    }));
  }

  const campaignRows = (accountId: string, ids?: string[]) => getAll("campaign/get", {
    advertiser_id: numericId(P, accountId),
    fields: JSON.stringify(["campaign_id", "campaign_name", "operation_status", "secondary_status", "objective_type", "budget", "budget_mode"]),
    ...(ids ? { filtering: JSON.stringify({ campaign_ids: ids }) } : {}),
  }, 100);
  const dailyBudget = (r: Obj) => (r.budget_mode === "BUDGET_MODE_DAY" && num(P, r.budget) > 0 ? toMicros(P, r.budget) : null);

  return {
    platform: P,

    async listAccounts() {
      // app_id ve secret bu uçta sorgu parametresidir (resmî SDK); hata metinleri URL içermez.
      const granted = arr((await get("oauth2/advertiser/get", { app_id: cfg.appId, secret: cfg.appSecret })).list)
        .map((a) => str(obj(a).advertiser_id)).filter((x): x is string => !!x);
      const out: RemoteAccount[] = [];
      for (let i = 0; i < granted.length; i += 100) {
        const data = await get("advertiser/info", {
          advertiser_ids: JSON.stringify(granted.slice(i, i + 100)), fields: JSON.stringify(["advertiser_id", "name", "currency", "timezone", "display_timezone"]),
        });
        for (const a of arr(data.list).map(obj)) {
          const id = str(a.advertiser_id);
          if (id) out.push({ externalId: id, name: str(a.name) ?? id, currency: str(a.currency) ?? "", timezone: str(a.display_timezone) ?? str(a.timezone) ?? "Europe/Istanbul" });
        }
      }
      return out;
    },

    async fetchCampaigns(accountId) {
      return (await campaignRows(accountId)).map((r): RemoteCampaign => {
        const id = str(r.campaign_id);
        if (!id) throw new AdsApiError(P, "unexpected");
        return {
          externalId: id, name: str(r.campaign_name) ?? id, objective: str(r.objective_type),
          status: str(r.secondary_status)?.includes("DELETE") || r.operation_status === "DELETE" ? "removed" : r.operation_status === "ENABLE" ? "active" : "paused",
          dailyBudgetMicros: dailyBudget(r), budgetExternalId: null, budgetShared: false,
        };
      });
    },

    async fetchDaily(accountId, range) {
      const run = (metrics: string[]) => report(accountId, range, { report_type: "BASIC", data_level: "AUCTION_CAMPAIGN" }, ["campaign_id"], metrics);
      const core = ["spend", "impressions", "clicks", "conversion"];
      // Doğrulanamadı: satın alma değerini veren metriğin adı "total_complete_payment_rate" (adı yanıltıcı, tutar döndürür).
      const rows = await withOptional(() => run([...core, "total_complete_payment_rate"]), () => run(core));
      return rows.map((r): RemoteDaily => {
        const id = str(r.d.campaign_id);
        if (!id) throw new AdsApiError(P, "unexpected");
        return { campaignExternalId: id, ...base(r), conversions: num(P, r.m.conversion), conversionValue: num(P, r.m.total_complete_payment_rate) };
      });
    },

    async fetchGeo(accountId, range) {
      const run = (dimension: string) => {
        const go = (metrics: string[]) => report(accountId, range, { report_type: "AUDIENCE", data_level: "AUCTION_ADVERTISER" }, ["advertiser_id", dimension], metrics);
        // Doğrulanamadı: "conversion" metriğinin konum kırılımıyla birlikte istenip istenemediği. Reddedilirse dönüşüm null kalır.
        return withOptional(() => go(["spend", "impressions", "clicks", "conversion"]), () => go(["spend", "impressions", "clicks"]));
      };
      const countries = await run("country_code");
      const regions = await run("province_id");
      const names = regions.length ? await provinces(accountId) : new Map<string, { name: string; country: string | null }>();
      const row = (level: RemoteGeo["level"], place: Place, r: { d: Obj; m: Obj }): RemoteGeo => ({ level, ...place, ...base(r), conversions: numOrNull(P, r.m.conversion) });
      return mergeGeo([
        ...countries.map((r) => row("country", normalizeCountry(str(r.d.country_code)), r)),
        ...regions.map((r) => {
          const id = str(r.d.province_id);
          const hit = id ? names.get(id) : undefined;
          return row("region", normalizeRegion(hit?.name ?? id, hit?.country), r);
        }),
      ]);
    },

    async setCampaignStatus(accountId, campaignId, status) {
      await post("campaign/status/update", {
        advertiser_id: numericId(P, accountId), campaign_ids: [numericId(P, campaignId)], operation_status: status === "active" ? "ENABLE" : "DISABLE",
      });
    },

    async setDailyBudget(accountId, campaign, micros) {
      const id = numericId(P, campaign.externalId);
      const live = (await campaignRows(accountId, [id])).find((r) => str(r.campaign_id) === id);
      if (!live || dailyBudget(live) === null) {
        throw new AdsApiError(P, "invalid", null, null, "üzerinde bu kampanyanın kendi günlük bütçesi yok; bütçe buradan değiştirilemez.");
      }
      await post("campaign/update", { advertiser_id: numericId(P, accountId), campaign_id: id, budget: micros / 1_000_000 });
    },
  };
}

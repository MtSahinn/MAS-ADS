import type { AdPlatformAdapter, DateRange, RemoteAccount, RemoteCampaign, RemoteDaily, RemoteGeo, RemoteKeyword } from "@/lib/contracts";
import { assertRange } from "./dates";
import { AdsApiError } from "./errors";
import { kindOfStatus, requestJson, type HttpDeps } from "./http";
import { arr, int, isObj, num, numericId, obj, str, type Obj } from "./parse";
import { mergeKeywords } from "./keywords";
import { mergeGeo, normalizeCity, normalizeCountry, normalizePostal, normalizeRegion, type GoogleTarget } from "./regions";

/**
 * Google Ads REST v26. Geliştirici token'ı 2026-09-09'da kaldırıldı; erişim Google Cloud projesine bağlıdır,
 * bu yüzden developer-token başlığı bilerek gönderilmez.
 */
const BASE = "https://googleads.googleapis.com/v26";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const P = "google";

export type GoogleConfig = {
  clientId: string; clientSecret: string; refreshToken: string;
  /** Yönetici (MCC) hesap no. Doluysa tüm çağrılar bu hesap üzerinden yapılır. */
  loginCustomerId?: string | null;
};

const AUTH = new Set(["UNAUTHENTICATED", "OAUTH_TOKEN_EXPIRED", "OAUTH_TOKEN_REVOKED", "OAUTH_TOKEN_INVALID", "invalid_grant"]);
const RATE = new Set(["RESOURCE_EXHAUSTED", "RESOURCE_TEMPORARILY_EXHAUSTED"]);

export function googleError(status: number, body: unknown): AdsApiError | null {
  // searchStream hatayı da dizi içinde döndürür; akışın ortasında da gelebilir.
  const error = (Array.isArray(body) ? body : [body]).map((b) => obj(b).error).find((e) => e !== undefined);
  if (error === undefined) return null;
  // OAuth ucu: {"error":"invalid_grant"}
  if (typeof error === "string") return new AdsApiError(P, AUTH.has(error) ? "auth" : "config", error.toUpperCase(), status);
  const e = obj(error);
  const inner = arr(e.details).flatMap((d) => arr(obj(d).errors)).map((x) => Object.values(obj(obj(x).errorCode))[0]).find((c) => typeof c === "string") as string | undefined;
  const code = inner ?? str(e.status);
  if (code === "CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION") {
    return new AdsApiError(P, "permission", code, status, "erişimi yalnızca test hesaplarına açık. Google Cloud projesi için canlı erişim onayı alınmalı.");
  }
  if (code && AUTH.has(code)) return new AdsApiError(P, "auth", code, status);
  if (code && RATE.has(code)) return new AdsApiError(P, "rate", code, status);
  return new AdsApiError(P, kindOfStatus(status >= 400 ? status : Number(e.code) || 500), code, status);
}

const rowsOf = (body: unknown): Obj[] => {
  if (!Array.isArray(body)) throw new AdsApiError(P, "unexpected");
  return body.flatMap((batch) => arr(obj(batch).results)).map(obj);
};
const metricsOf = (r: Obj) => {
  const m = obj(r.metrics);
  return {
    impressions: int(P, m.impressions), clicks: int(P, m.clicks), costMicros: int(P, m.costMicros),
    conversions: num(P, m.conversions),
  };
};
const METRICS = "metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions";
const STATUS = { ENABLED: "active", PAUSED: "paused", REMOVED: "removed" } as const;
/** Google'ın Türkiye için konum numarası */
const TURKEY = "2792";
const REGION_SEGMENTS = [["geo_target_region", "geoTargetRegion"], ["geo_target_province", "geoTargetProvince"], ["geo_target_state", "geoTargetState"]] as const;

export function createGoogleAdapter(cfg: GoogleConfig, deps: HttpDeps = {}): AdPlatformAdapter {
  const login = cfg.loginCustomerId ? numericId(P, cfg.loginCustomerId.replace(/-/g, "")) : null;
  let token: { value: string; until: number } | null = null;

  async function accessToken(): Promise<string> {
    if (token && token.until > Date.now()) return token.value;
    const body = obj(await requestJson({
      platform: P, url: GOOGLE_TOKEN_URL, method: "POST", mode: "read", toError: googleError,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: cfg.clientId, client_secret: cfg.clientSecret, refresh_token: cfg.refreshToken, grant_type: "refresh_token",
      }).toString(),
    }, deps));
    const value = str(body.access_token);
    if (!value) throw new AdsApiError(P, "unexpected");
    token = { value, until: Date.now() + (num(P, body.expires_in) - 60) * 1000 };
    return value;
  }

  async function call(path: string, mode: "read" | "write", body?: unknown, useLogin = true): Promise<unknown> {
    const headers: Record<string, string> = { Authorization: `Bearer ${await accessToken()}` };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (login && useLogin) headers["login-customer-id"] = login;
    return requestJson({ platform: P, url: `${BASE}/${path}`, method: body === undefined ? "GET" : "POST", headers, body: body === undefined ? undefined : JSON.stringify(body), mode, toError: googleError }, deps);
  }
  const query = async (customerId: string, gaql: string) =>
    rowsOf(await call(`customers/${numericId(P, customerId)}/googleAds:searchStream`, "read", { query: gaql }));

  const between = (r: DateRange) => { assertRange(r); return `segments.date BETWEEN '${r.from}' AND '${r.to}'`; };

  async function geoTargets(customerId: string, resourceNames: Iterable<string>): Promise<Map<string, GoogleTarget>> {
    const ids = [...new Set(resourceNames)].map((n) => numericId(P, n.replace(/^geoTargetConstants\//, "")));
    const out = new Map<string, GoogleTarget>();
    for (let i = 0; i < ids.length; i += 500) {
      const rows = await query(customerId, `SELECT geo_target_constant.id, geo_target_constant.name, geo_target_constant.canonical_name, geo_target_constant.country_code, geo_target_constant.target_type FROM geo_target_constant WHERE geo_target_constant.id IN (${ids.slice(i, i + 500).join(", ")})`);
      for (const r of rows) {
        const g = obj(r.geoTargetConstant);
        const id = str(g.id);
        if (id) out.set(id, { id, name: str(g.name) ?? str(g.canonicalName) ?? id, canonical: str(g.canonicalName), country: str(g.countryCode) });
      }
    }
    return out;
  }

  function campaignOf(r: Obj): RemoteCampaign {
    const c = obj(r.campaign), b = obj(r.campaignBudget);
    const externalId = str(c.id);
    if (!externalId) throw new AdsApiError(P, "unexpected");
    const daily = b.amountMicros !== undefined && (b.period === undefined || b.period === "DAILY");
    return {
      externalId, name: str(c.name) ?? externalId,
      status: STATUS[str(c.status) as keyof typeof STATUS] ?? "paused",
      objective: str(c.advertisingChannelType),
      dailyBudgetMicros: daily ? int(P, b.amountMicros) : null,
      budgetExternalId: str(b.id),
      budgetShared: b.explicitlyShared === true || int(P, b.referenceCount) > 1,
    };
  }
  const CAMPAIGN_SELECT = "SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, campaign_budget.id, campaign_budget.amount_micros, campaign_budget.period, campaign_budget.explicitly_shared, campaign_budget.reference_count FROM campaign";

  async function mutate(accountId: string, resource: "campaigns" | "campaignBudgets", updateMask: string, update: Obj) {
    const res = obj(await call(`customers/${numericId(P, accountId)}/${resource}:mutate`, "write", { operations: [{ updateMask, update }] }));
    if (arr(res.results).length !== 1) throw new AdsApiError(P, "uncertain");
  }

  return {
    platform: P,

    /**
     * MCC tanımlıysa onun altındaki etkin reklam hesapları; değilse yalnızca kullanıcının doğrudan eriştiği hesaplar.
     * (MCC üzerinden erişilen hesap login-customer-id olmadan okunamaz, bu yüzden MCC'siz durumda alt hesaplar listelenmez.)
     */
    async listAccounts() {
      const roots = login ? [login] : arr(obj(await call("customers:listAccessibleCustomers", "read", undefined, false)).resourceNames)
        .map((n) => String(n).replace(/^customers\//, ""));
      const out = new Map<string, RemoteAccount>();
      let firstError: unknown = null, okCount = 0;
      for (const root of roots) {
        try {
          const rows = await query(root, `SELECT customer_client.id, customer_client.descriptive_name, customer_client.currency_code, customer_client.time_zone, customer_client.manager, customer_client.status FROM customer_client WHERE customer_client.status = 'ENABLED'${login ? "" : " AND customer_client.level = 0"}`);
          okCount++;
          for (const r of rows) {
            const c = obj(r.customerClient);
            const id = str(c.id);
            if (!id || c.manager === true) continue;
            out.set(id, { externalId: id, name: str(c.descriptiveName) ?? id, currency: str(c.currencyCode) ?? "", timezone: str(c.timeZone) ?? "Europe/Istanbul" });
          }
        } catch (e) {
          // Kapatılmış tek bir hesap listenin tamamını düşürmesin.
          if (!(e instanceof AdsApiError) || (e.kind !== "permission" && e.kind !== "invalid")) throw e;
          firstError ??= e;
        }
      }
      if (!okCount && firstError) throw firstError;
      return [...out.values()];
    },

    async fetchCampaigns(accountId) {
      return (await query(accountId, CAMPAIGN_SELECT)).map(campaignOf);
    },

    async fetchDaily(accountId, range) {
      const rows = await query(accountId, `SELECT campaign.id, segments.date, ${METRICS}, metrics.conversions_value FROM campaign WHERE ${between(range)}`);
      return rows.map((r): RemoteDaily => {
        const id = str(obj(r.campaign).id), date = str(obj(r.segments).date);
        if (!id || !date) throw new AdsApiError(P, "unexpected");
        return { campaignExternalId: id, date, ...metricsOf(r), conversionValue: num(P, obj(r.metrics).conversionsValue) };
      });
    },

    /** Performance Max kampanyalarında anahtar kelime yoktur; yalnızca arama ağı döner. */
    async fetchKeywords(accountId, range) {
      let rows: Obj[];
      try {
        rows = await query(accountId, `SELECT segments.date, ad_group_criterion.keyword.text, ${METRICS} FROM keyword_view WHERE ${between(range)}`);
      } catch (e) {
        // Ek ayrıntıdır: Google sorguyu reddederse kampanya ve konum verisi yine kaydedilir.
        if (!(e instanceof AdsApiError) || e.kind !== "invalid") throw e;
        console.warn("[google] anahtar kelimeler alınamadı", e.code ?? "");
        return [];
      }
      return mergeKeywords(rows.flatMap((r): RemoteKeyword[] => {
        const date = str(obj(r.segments).date), keyword = str(obj(obj(r.adGroupCriterion).keyword).text);
        return date && keyword ? [{ date, keyword, ...metricsOf(r) }] : [];
      }));
    },

    /** user_location_view: kişinin fiziksel konumu (ilgilendiği yer değil). */
    async fetchGeo(accountId, range) {
      const base = (segment = "") => `SELECT segments.date, user_location_view.country_criterion_id${segment}, ${METRICS} FROM user_location_view WHERE ${between(range)}`;
      const countryOf = (r: Obj) => str(obj(r.userLocationView).countryCriterionId) ?? "";
      const dateOf = (r: Obj) => { const d = str(obj(r.segments).date); if (!d) throw new AdsApiError(P, "unexpected"); return d; };

      const countryRows = await query(accountId, base());
      const total = countryRows.reduce((s, r) => s + metricsOf(r).impressions, 0);

      // Doğrulanamadı: Türkiye illerinin hangi segmentte (region / province / state) döndüğü belgede yazmıyor.
      // Her ülke için gösterimi en çok kapsayan segment seçilir; segmentler toplanmaz, yoksa aynı veri iki kez sayılırdı.
      const best = new Map<string, { covered: number; key: string; rows: Obj[] }>();
      for (const [field, jsonKey] of REGION_SEGMENTS) {
        if (total === 0) break;
        const byCountry = new Map<string, Obj[]>();
        for (const r of await query(accountId, base(`, segments.${field}`))) {
          const list = byCountry.get(countryOf(r));
          if (list) list.push(r); else byCountry.set(countryOf(r), [r]);
        }
        for (const [country, rows] of byCountry) {
          const covered = rows.reduce((s, r) => s + (str(obj(r.segments)[jsonKey]) ? metricsOf(r).impressions : 0), 0);
          const prev = best.get(country);
          if (!prev || covered > prev.covered) best.set(country, { covered, key: jsonKey, rows });
        }
        if ([...best.values()].reduce((s, b) => s + b.covered, 0) >= total) break;
      }

      // İlçe ve posta kodu ek ayrıntıdır: Google bu alanlardan birini reddederse il ve ülke verisi yine kaydedilir.
      const fine = async (field: string): Promise<Obj[]> => {
        if (total === 0) return [];
        try { return await query(accountId, base(`, segments.${field}`)); } catch (e) {
          if (!(e instanceof AdsApiError) || e.kind !== "invalid") throw e;
          console.warn(`[google] ${field} kırılımı alınamadı`, e.code ?? "");
          return [];
        }
      };
      // Doğrulanamadı: Türkiye ilçeleri city veya district alanında gelebilir. District yalnızca Türkiye'de gösterim varsa sorulur.
      const turkish = countryRows.some((r) => countryOf(r) === TURKEY && metricsOf(r).impressions > 0);
      const [cities, postals, districts] = await Promise.all([fine("geo_target_city"), fine("geo_target_postal_code"), turkish ? fine("geo_target_district") : []]);
      const cityOf = (r: Obj) => str(obj(r.segments).geoTargetCity) ?? str(obj(r.segments).geoTargetDistrict), postalOf = (r: Obj) => str(obj(r.segments).geoTargetPostalCode);

      const names = new Set<string>();
      for (const n of [...[...cities, ...districts].map(cityOf), ...postals.map(postalOf)]) if (n) names.add(n);
      for (const r of countryRows) if (/^[1-9]\d*$/.test(countryOf(r))) names.add(countryOf(r));
      for (const b of best.values()) for (const r of b.rows) { const n = str(obj(r.segments)[b.key]); if (n) names.add(n); }
      const targets = names.size ? await geoTargets(accountId, names) : new Map<string, GoogleTarget>();

      const out: RemoteGeo[] = countryRows.map((r) => {
        const g = targets.get(countryOf(r));
        return { date: dateOf(r), level: "country", ...normalizeCountry(g?.country ?? (countryOf(r) || null)), ...metricsOf(r) };
      });
      for (const [country, b] of best) for (const r of b.rows) {
        const id = str(obj(r.segments)[b.key])?.replace(/^geoTargetConstants\//, "");
        const g = id ? targets.get(id) : undefined;
        out.push({ date: dateOf(r), level: "region", ...normalizeRegion(g?.name ?? id, g?.country ?? targets.get(country)?.country), ...metricsOf(r) });
      }
      const target = (n: string | null) => (n ? targets.get(n.replace(/^geoTargetConstants\//, "")) : undefined);
      const placeOfCity = (r: Obj) => normalizeCity(target(cityOf(r)), targets.get(countryOf(r))?.country);
      // İki alan toplanmaz. İlçeye yerleşen gösterimi çok olan, eşitse yer bildirilen gösterimi çok olan seçilir.
      const seen = (rows: Obj[], ok: (r: Obj) => boolean) => rows.reduce((n, r) => n + (countryOf(r) === TURKEY && ok(r) ? metricsOf(r).impressions : 0), 0);
      const gain = (ok: (r: Obj) => boolean) => seen(districts, ok) - seen(cities, ok);
      const byDistrict = (gain((r) => !placeOfCity(r).code.startsWith("?")) || gain((r) => !!cityOf(r))) > 0;
      const chosen = byDistrict ? [...cities.filter((r) => countryOf(r) !== TURKEY), ...districts.filter((r) => countryOf(r) === TURKEY)] : cities;
      for (const r of chosen) out.push({ date: dateOf(r), level: "city", ...placeOfCity(r), ...metricsOf(r) });
      for (const r of postals) out.push({ date: dateOf(r), level: "postal", ...normalizePostal(target(postalOf(r)), targets.get(countryOf(r))?.country), ...metricsOf(r) });
      return mergeGeo(out);
    },

    async setCampaignStatus(accountId, campaignId, status) {
      await mutate(accountId, "campaigns", "status", {
        resourceName: `customers/${numericId(P, accountId)}/campaigns/${numericId(P, campaignId)}`, status: status === "active" ? "ENABLED" : "PAUSED",
      });
    },

    async setDailyBudget(accountId, campaign, micros) {
      // Son senkrondan sonra bütçe paylaşılan hale gelmiş olabilir; başka kampanyaları etkilememek için canlı durum okunur.
      const [row] = await query(accountId, `${CAMPAIGN_SELECT} WHERE campaign.id = ${numericId(P, campaign.externalId)}`);
      const live = row && isObj(row.campaign) ? campaignOf(row) : null;
      if (!live?.budgetExternalId || live.dailyBudgetMicros === null || live.budgetShared) {
        throw new AdsApiError(P, "invalid", null, null, "üzerinde bu kampanyanın kendine ait günlük bütçesi yok; bütçe buradan değiştirilemez.");
      }
      await mutate(accountId, "campaignBudgets", "amountMicros", {
        resourceName: `customers/${numericId(P, accountId)}/campaignBudgets/${numericId(P, live.budgetExternalId)}`, amountMicros: String(micros),
      });
    },
  };
}

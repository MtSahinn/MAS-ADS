import { createHmac } from "node:crypto";
import type { AdPlatformAdapter, DateRange, RemoteAccount, RemoteCampaign, RemoteDaily, RemoteGeo } from "@/lib/contracts";
import { chunkRange } from "./dates";
import { AdsApiError } from "./errors";
import { kindOfStatus, requestJson, withQuery, type HttpDeps } from "./http";
import { arr, int, numOrNull, num, numericId, obj, str, toMicros, type Obj } from "./parse";
import { mergeGeo, normalizeCountry, normalizeRegion } from "./regions";

export const META_VERSION = "v27.0";
export const META_GRAPH = `https://graph.facebook.com/${META_VERSION}`;
const P = "meta";
export type MetaConfig = { accessToken: string; appSecret?: string | null };

/** Alt birimi olmayan para birimleri (Marketing API "Currencies" sayfası). Diğerleri 1/100 birimle gönderilir. */
const NO_MINOR = new Set(["CLP", "COP", "CRC", "HUF", "ISK", "IDR", "JPY", "KRW", "PYG", "TWD", "VND"]);
const microsPerUnit = (currency: string) => (NO_MINOR.has(currency) ? 1_000_000 : 10_000);

/** Meta istek sınırını HTTP 400/403 ile de bildirir; kod belirleyicidir. */
const RATE = (c: number) => [4, 17, 32, 613].includes(c) || (c >= 80000 && c <= 80014);
export function metaError(status: number, body: unknown): AdsApiError | null {
  const raw = obj(body).error;
  if (raw === undefined) return null;
  const e = obj(raw);
  const code = Number(e.code);
  const sub = str(e.error_subcode);
  const label = `${code}${sub ? `/${sub}` : ""}`;
  const kind = code === 190 || code === 102 ? "auth"
    : RATE(code) ? "rate"
      : code === 10 || (code >= 200 && code <= 299) ? "permission"
        : code === 1 || code === 2 || e.is_transient === true ? "temporary"
          : status >= 400 ? kindOfStatus(status) : "unexpected";
  return new AdsApiError(P, kind, label, status);
}

/**
 * "Dönüşüm" tanımı: satın alma + potansiyel müşteri + kayıt + başlatılan mesajlaşma.
 * Aynı olay birden çok action_type altında döner (omni_purchase, purchase'ı da kapsar), bu yüzden
 * her gruptan yalnızca ilk bulunan sayılır.
 * Doğrulanamadı: tür adlarının tam listesi; gerçek hesap yanıtıyla karşılaştırılmalı.
 */
const PURCHASE = ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"];
const CONVERSION_GROUPS = [
  PURCHASE,
  ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead"],
  ["omni_complete_registration", "complete_registration", "offsite_conversion.fb_pixel_complete_registration"],
  ["onsite_conversion.messaging_conversation_started_7d"],
];
function firstOf(list: unknown, types: string[]): number {
  const byType = new Map(arr(list).map((a) => [str(obj(a).action_type), obj(a).value]));
  const hit = types.find((x) => byType.has(x));
  return hit ? num(P, byType.get(hit)) : 0;
}
const conversionsOf = (r: Obj) => CONVERSION_GROUPS.reduce((s, g) => s + firstOf(r.actions, g), 0);

export function createMetaAdapter(cfg: MetaConfig, deps: HttpDeps = {}): AdPlatformAdapter {
  const proof = cfg.appSecret ? createHmac("sha256", cfg.appSecret).update(cfg.accessToken).digest("hex") : undefined;
  const headers = { Authorization: `Bearer ${cfg.accessToken}` };

  const get = async (path: string, params: Record<string, string | undefined>) =>
    obj(await requestJson({ platform: P, url: withQuery(`${META_GRAPH}/${path}`, { ...params, appsecret_proof: proof }), headers, mode: "read", toError: metaError }, deps));

  /** paging.next adresi token içerebildiği için izlenmez; yalnızca "after" imleci kullanılır. */
  async function getAll(path: string, params: Record<string, string>): Promise<Obj[]> {
    const out: Obj[] = [];
    let after: string | undefined;
    for (let page = 0; page < 2000; page++) {
      const body = await get(path, { ...params, after });
      if (!Array.isArray(body.data)) throw new AdsApiError(P, "unexpected");
      out.push(...body.data.map(obj));
      const paging = obj(body.paging);
      if (!paging.next) return out;
      const next = str(obj(paging.cursors).after);
      if (!next || next === after) throw new AdsApiError(P, "unexpected");
      after = next;
    }
    throw new AdsApiError(P, "unexpected");
  }
  async function post(path: string, params: Record<string, string>) {
    const body = obj(await requestJson({
      platform: P, url: `${META_GRAPH}/${path}`, method: "POST", mode: "write", toError: metaError,
      headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ ...params, ...(proof ? { appsecret_proof: proof } : {}) }).toString(),
    }, deps));
    if (body.success !== true) throw new AdsApiError(P, "uncertain");
  }

  const account = (id: string) => `act_${numericId(P, id.replace(/^act_/, ""))}`;
  const currencies = new Map<string, string>();
  async function currencyOf(accountId: string): Promise<string> {
    const known = currencies.get(accountId);
    if (known) return known;
    const c = str((await get(account(accountId), { fields: "currency" })).currency);
    if (!c) throw new AdsApiError(P, "unexpected");
    currencies.set(accountId, c);
    return c;
  }

  async function insights(accountId: string, range: DateRange, params: Record<string, string>): Promise<Obj[]> {
    const out: Obj[] = [];
    // Uzun aralıkta Meta "veri miktarını azaltın" hatası verebildiği için 30 günlük parçalar. "until" günü dahildir.
    for (const part of chunkRange(range, 30)) {
      out.push(...await getAll(`${account(accountId)}/insights`, {
        ...params, time_range: JSON.stringify({ since: part.from, until: part.to }), time_increment: "1",
        use_unified_attribution_setting: "true", limit: "500",
      }));
    }
    return out;
  }
  const base = (r: Obj) => {
    const date = str(r.date_start);
    if (!date) throw new AdsApiError(P, "unexpected");
    return { date, impressions: int(P, r.impressions), clicks: int(P, r.clicks), costMicros: toMicros(P, r.spend) };
  };

  return {
    platform: P,

    async listAccounts() {
      const rows = await getAll("me/adaccounts", { fields: "account_id,name,currency,timezone_name", limit: "200" });
      return rows.map((r): RemoteAccount => {
        const id = str(r.account_id);
        if (!id) throw new AdsApiError(P, "unexpected");
        return { externalId: id, name: str(r.name) ?? id, currency: str(r.currency) ?? "", timezone: str(r.timezone_name) ?? "Europe/Istanbul" };
      });
    },

    async fetchCampaigns(accountId) {
      const unit = microsPerUnit(await currencyOf(accountId));
      const rows = await getAll(`${account(accountId)}/campaigns`, { fields: "id,name,status,objective,daily_budget", limit: "200" });
      return rows.map((r): RemoteCampaign => {
        const id = str(r.id);
        if (!id) throw new AdsApiError(P, "unexpected");
        // Alan yoksa veya 0 ise bütçe reklam setlerindedir (ya da toplam bütçedir).
        const daily = numOrNull(P, r.daily_budget);
        return {
          externalId: id, name: str(r.name) ?? id, objective: str(r.objective),
          status: r.status === "ACTIVE" ? "active" : r.status === "PAUSED" ? "paused" : "removed",
          dailyBudgetMicros: daily ? daily * unit : null, budgetExternalId: null, budgetShared: false,
        };
      });
    },

    async fetchDaily(accountId, range) {
      const rows = await insights(accountId, range, { level: "campaign", fields: "campaign_id,impressions,clicks,spend,actions,action_values" });
      return rows.map((r): RemoteDaily => {
        const id = str(r.campaign_id);
        if (!id) throw new AdsApiError(P, "unexpected");
        return { campaignExternalId: id, ...base(r), conversions: conversionsOf(r), conversionValue: firstOf(r.action_values, PURCHASE) };
      });
    },

    async fetchGeo(accountId, range) {
      const countries = await insights(accountId, range, { level: "account", breakdowns: "country", fields: "impressions,clicks,spend,actions" });
      // Meta bölge kırılımında Meta dışı dönüşümleri vermez: 0 değil null. Yanıt ülkeyi içermediği için ad Türkiye illeriyle eşleştirilir.
      const regions = await insights(accountId, range, { level: "account", breakdowns: "region", fields: "impressions,clicks,spend" });
      return mergeGeo([
        ...countries.map((r): RemoteGeo => ({ level: "country", ...normalizeCountry(str(r.country)), ...base(r), conversions: conversionsOf(r) })),
        ...regions.map((r): RemoteGeo => ({ level: "region", ...normalizeRegion(str(r.region)), ...base(r), conversions: null })),
      ]);
    },

    async setCampaignStatus(_accountId, campaignId, status) {
      await post(numericId(P, campaignId), { status: status === "active" ? "ACTIVE" : "PAUSED" });
    },

    async setDailyBudget(accountId, campaign, micros) {
      const unit = microsPerUnit(await currencyOf(accountId));
      if (micros % unit !== 0) throw new AdsApiError(P, "invalid", null, null, "bu para biriminde bu kadar küsuratlı bütçe kabul etmiyor.");
      // Bütçe son senkrondan sonra reklam setlerine taşınmışsa buraya yazmak kampanyanın bütçe yapısını değiştirirdi.
      const live = await get(numericId(P, campaign.externalId), { fields: "daily_budget" });
      if (!numOrNull(P, live.daily_budget)) {
        throw new AdsApiError(P, "invalid", null, null, "üzerinde bu kampanyanın kendi günlük bütçesi yok; bütçe buradan değiştirilemez.");
      }
      await post(numericId(P, campaign.externalId), { daily_budget: String(micros / unit) });
    },
  };
}

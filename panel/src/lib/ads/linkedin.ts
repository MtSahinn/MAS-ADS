import type { AdPlatformAdapter, DateRange, RemoteAccount, RemoteCampaign, RemoteDaily, RemoteGeo } from "@/lib/contracts";
import { countryOf, regionOf } from "./countries";
import { addDays, chunkRange, eachDate } from "./dates";
import { AdsApiError } from "./errors";
import { kindOfStatus, requestJson, type HttpDeps } from "./http";
import { int, num, numericId, numOrNull, obj, str, toMicros, type Obj } from "./parse";
import { mergeGeo } from "./regions";

/**
 * LinkedIn Marketing API. Uçlar, alanlar ve durum adları resmî belgelerden (Kasım 2026 sürümü) alındı.
 * Doğrulanamadı: gerçek hesapla hiç denenmedi. Panelde salt okunurdur.
 * Sürümler yaklaşık bir yıl sonra kapanır; kapanınca LinkedIn 426 döner ve LINKEDIN_VERSION yükseltilir.
 */
export const LINKEDIN_VERSION = "202611";
export const LINKEDIN_REST = "https://api.linkedin.com/rest";
const LINKEDIN_GEO = "https://api.linkedin.com/v2/geo";
const P = "linkedin";
const MAX_ELEMENTS = 15_000;
export type LinkedinConfig = { accessToken: string };

export function linkedinError(status: number, body: unknown): AdsApiError | null {
  if (status < 400) return null;
  const b = obj(body);
  return new AdsApiError(P, kindOfStatus(status), str(b.code) ?? str(b.serviceErrorCode), status);
}

/** "urn:li:sponsoredCampaign:123" → "123" */
const urnId = (v: unknown): string | null => /^urn:li:\w+:(\d{1,25})$/.exec(str(Array.isArray(v) ? v[0] : v) ?? "")?.[1] ?? null;
const restDate = (d: string) => `(year:${Number(d.slice(0, 4))},month:${Number(d.slice(5, 7))},day:${Number(d.slice(8))})`;
const readOnly = () => new AdsApiError(P, "invalid", null, null, "yalnızca okunur: bu platformda değişiklik panelden yapılmıyor. Değişikliği LinkedIn Campaign Manager'da yapın.");

export function createLinkedinAdapter(cfg: LinkedinConfig, deps: HttpDeps = {}): AdPlatformAdapter {
  const headers = { Authorization: `Bearer ${cfg.accessToken}`, "Linkedin-Version": LINKEDIN_VERSION, "X-Restli-Protocol-Version": "2.0.0" };
  // Sorgu elle kurulur: Rest.li ayraçları ( ) : , kodlanmadan, URN içindeki iki nokta ise kodlanmış gitmelidir.
  const get = async (url: string) => obj(await requestJson({ platform: P, url, headers, mode: "read", toError: linkedinError }, deps));

  async function search(path: string, query: string): Promise<Obj[]> {
    const out: Obj[] = [];
    let token: string | null = null;
    for (let page = 0; page < 2000; page++) {
      const body: Obj = await get(`${LINKEDIN_REST}/${path}?q=search${query}&pageSize=100${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`);
      if (!Array.isArray(body.elements)) throw new AdsApiError(P, "unexpected");
      out.push(...body.elements.map(obj));
      const next = str(obj(body.metadata).nextPageToken);
      if (!next) return out;
      if (next === token) throw new AdsApiError(P, "unexpected");
      token = next;
    }
    throw new AdsApiError(P, "unexpected");
  }

  /** Sayfalama yoktur ve yanıt 15.000 satırda sessizce kesilir; sınıra dayanan aralık ikiye bölünür. */
  async function analytics(accountId: string, range: DateRange, pivot: string, fields: string[]): Promise<Obj[]> {
    const account = numericId(P, accountId);
    const load = async (r: DateRange): Promise<Obj[]> => {
      const { elements } = await get(`${LINKEDIN_REST}/adAnalytics?q=analytics&pivot=${pivot}&timeGranularity=DAILY`
        + `&dateRange=(start:${restDate(r.from)},end:${restDate(r.to)})&accounts=List(urn%3Ali%3AsponsoredAccount%3A${account})&fields=dateRange,pivotValues,${fields.join(",")}`);
      if (!Array.isArray(elements)) throw new AdsApiError(P, "unexpected");
      if (elements.length < MAX_ELEMENTS) return elements.map(obj);
      if (r.from === r.to) throw new AdsApiError(P, "unexpected");
      const middle = addDays(r.from, Math.floor(eachDate(r).length / 2) - 1);
      return [...await load({ from: r.from, to: middle }), ...await load({ from: addDays(middle, 1), to: r.to })];
    };
    const out: Obj[] = [];
    for (const part of chunkRange(range, 30)) out.push(...await load(part));
    return out;
  }
  const base = (r: Obj) => {
    const d = obj(obj(r.dateRange).start), y = int(P, d.year), m = int(P, d.month), day = int(P, d.day);
    if (!y || !m || !day) throw new AdsApiError(P, "unexpected");
    return {
      date: `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      impressions: int(P, r.impressions), clicks: int(P, r.clicks), costMicros: toMicros(P, r.costInLocalCurrency),
    };
  };
  /** "Dönüşüm": site dönüşümleri + LinkedIn formundan gelen potansiyel müşteriler. İkisi de gelmediyse null. */
  const conversions = (r: Obj): number | null => {
    const site = numOrNull(P, r.externalWebsiteConversions), leads = numOrNull(P, r.oneClickLeads);
    return site === null && leads === null ? null : (site ?? 0) + (leads ?? 0);
  };

  /** Konum adları yalnızca görüntü içindir: okunamazsa satırlar "Bilinmeyen" altında kalır, senkron durmaz. */
  async function geoNames(ids: string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    for (let i = 0; i < ids.length; i += 50) {
      try {
        const { results } = await get(`${LINKEDIN_GEO}?ids=List(${ids.slice(i, i + 50).join(",")})&locale=(language:en,country:US)`);
        for (const [id, v] of Object.entries(obj(results))) {
          const name = str(obj(obj(v).defaultLocalizedName).value);
          if (name) out.set(id, name);
        }
      } catch (e) {
        if (!(e instanceof AdsApiError && (e.kind === "invalid" || e.kind === "permission"))) throw e;
      }
    }
    return out;
  }

  return {
    platform: P,

    async listAccounts() {
      return (await search("adAccounts", "")).filter((r) => r.status !== "REMOVED" && r.status !== "PENDING_DELETION").map((r): RemoteAccount => {
        const id = str(r.id);
        if (!id) throw new AdsApiError(P, "unexpected");
        // Rapor günleri her hesapta UTC'dir.
        return { externalId: id, name: str(r.name) ?? id, currency: str(r.currency) ?? "", timezone: "UTC" };
      });
    },

    async fetchCampaigns(accountId) {
      // Silinenler de istenir: geçmiş harcaması olan kampanya adsız kalmasın.
      const rows = await search(`adAccounts/${numericId(P, accountId)}/adCampaigns`, "&search=(status:(values:List(ACTIVE,PAUSED,ARCHIVED,COMPLETED,CANCELED,PENDING_DELETION,REMOVED)))");
      return rows.map((r): RemoteCampaign => {
        const id = str(r.id);
        if (!id) throw new AdsApiError(P, "unexpected");
        const daily = numOrNull(P, obj(r.dailyBudget).amount);
        return {
          externalId: id, name: str(r.name) ?? id, objective: str(r.objectiveType),
          status: r.status === "ACTIVE" ? "active" : r.status === "PAUSED" || r.status === "COMPLETED" ? "paused" : "removed",
          dailyBudgetMicros: daily ? toMicros(P, daily) : null, budgetExternalId: null, budgetShared: false,
        };
      });
    },

    async fetchDaily(accountId, range) {
      const rows = await analytics(accountId, range, "CAMPAIGN", ["impressions", "clicks", "costInLocalCurrency", "externalWebsiteConversions", "oneClickLeads", "conversionValueInLocalCurrency"]);
      return rows.map((r): RemoteDaily => {
        const id = urnId(r.pivotValues);
        if (!id) throw new AdsApiError(P, "unexpected");
        return { campaignExternalId: id, ...base(r), conversions: conversions(r) ?? 0, conversionValue: num(P, r.conversionValueInLocalCurrency) };
      });
    },

    /** LinkedIn üye konumunu yaklaşık verir ve günde 3 olaydan azını hiç vermez: toplam, hesap toplamından düşük çıkar. */
    async fetchGeo(accountId, range) {
      const load = async (pivot: string) => {
        try {
          return await analytics(accountId, range, pivot, ["impressions", "clicks", "costInLocalCurrency", "externalWebsiteConversions", "oneClickLeads"]);
        } catch (e) {
          // Konum kırılımı reddedilirse asıl rapor kaybolmaz.
          if (e instanceof AdsApiError && e.kind === "invalid") return [];
          throw e;
        }
      };
      const countries = await load("MEMBER_COUNTRY_V2"), regions = await load("MEMBER_REGION_V2");
      const names = await geoNames([...new Set([...countries, ...regions].map((r) => urnId(r.pivotValues)).filter((x): x is string => !!x))]);
      const nameOf = (r: Obj) => names.get(urnId(r.pivotValues) ?? "");
      return mergeGeo([
        ...countries.map((r): RemoteGeo => ({ level: "country", ...countryOf(nameOf(r)), ...base(r), conversions: conversions(r) })),
        ...regions.map((r): RemoteGeo => ({ level: "region", ...regionOf(nameOf(r)), ...base(r), conversions: conversions(r) })),
      ]);
    },

    async setCampaignStatus() { throw readOnly(); },
    async setDailyBudget() { throw readOnly(); },
  };
}

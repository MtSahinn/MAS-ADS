import type { AdPlatformAdapter, RemoteCampaign, RemoteDaily, RemoteGeo } from "@/lib/contracts";
import type { Platform } from "@/lib/db/schema";
import { addDays, dateIn, eachDate } from "./dates";
import { mergeGeo, NL_GEO, normalizeCountry, normalizeRegion } from "./regions";

/**
 * Örnek veri. Rastgelelik hesap no + tarihten türetilir: aynı gün her senkronda aynı değeri verir.
 * Yazma işlemleri dışarı çıkmaz; değişiklik yalnızca yerel veritabanında kalır (bkz. service.ts).
 */
export const DEMO_DAYS = 120;
export type DemoAccount = { platform: Platform; externalId: string; name: string; currency: string; timezone: string };

/** Yaklaşık il nüfusları (bin kişi); yalnızca örnek dağılım için. */
const POPULATION: Record<string, number> = {
  "01": 2280, "02": 610, "03": 750, "04": 500, "05": 342, "06": 5860, "07": 2720, "08": 169, "09": 1165, "10": 1276, "11": 228, "12": 283, "13": 359, "14": 326,
  "15": 275, "16": 3240, "17": 570, "18": 199, "19": 521, "20": 1061, "21": 1833, "22": 421, "23": 604, "24": 241, "25": 745, "26": 921, "27": 2193, "28": 455,
  "29": 142, "30": 282, "31": 1562, "32": 446, "33": 1954, "34": 15700, "35": 4493, "36": 272, "37": 381, "38": 1452, "39": 379, "40": 244, "41": 2130, "42": 2330,
  "43": 571, "44": 750, "45": 1475, "46": 1134, "47": 895, "48": 1081, "49": 392, "50": 317, "51": 372, "52": 770, "53": 346, "54": 1110, "55": 1382, "56": 336,
  "57": 226, "58": 637, "59": 1187, "60": 612, "61": 822, "62": 86, "63": 2237, "64": 375, "65": 1118, "66": 413, "67": 586, "68": 439, "69": 83, "70": 262,
  "71": 283, "72": 654, "73": 570, "74": 206, "75": 91, "76": 206, "77": 307, "78": 250, "79": 156, "80": 561, "81": 412,
};
const COUNTRIES: Record<string, number> = { TR: 930, DE: 34, NL: 11, AT: 7, FR: 7, BE: 6, GB: 5 };
const COUNTRIES_NL: Record<string, number> = { NL: 955, BE: 26, DE: 14, GB: 5 };
/** Hollanda örneği: Rotterdam çevresinde çalışan bir işletme. Belediye → ağırlık */
const NL_CITIES: [string, number][] = [["GM0599", 400], ["GM0518", 150], ["GM0363", 120], ["GM0606", 60], ["GM0503", 50], ["GM0344", 45], ["GM0622", 40], ["GM0502", 38], ["GM0505", 32], ["GM0758", 25], ["GM0772", 22], ["GM0855", 18]];
const isDutch = (a: DemoAccount) => a.timezone === "Europe/Amsterdam";

type Template = { name: string; objective: string; budget: number; ctr: number; cvr: number; value: number; trend: number; paused?: true; noBudget?: true; shared?: true };
const TEMPLATES: Record<Platform, Template[]> = {
  google: [
    { name: "Arama · Marka", objective: "SEARCH", budget: 450, ctr: 0.115, cvr: 0.082, value: 900, trend: 0.05 },
    { name: "Arama · Genel Hizmet", objective: "SEARCH", budget: 1200, ctr: 0.047, cvr: 0.038, value: 780, trend: 0.2 },
    { name: "Performance Max · Satış", objective: "PERFORMANCE_MAX", budget: 1600, ctr: 0.018, cvr: 0.029, value: 850, trend: 0.35 },
    { name: "YouTube · Tanıtım", objective: "VIDEO", budget: 350, ctr: 0.006, cvr: 0.004, value: 500, trend: -0.1, shared: true },
    { name: "Görüntülü · Yeniden Pazarlama", objective: "DISPLAY", budget: 300, ctr: 0.008, cvr: 0.012, value: 620, trend: -0.2, paused: true },
  ],
  meta: [
    { name: "Satış · Katalog", objective: "OUTCOME_SALES", budget: 1400, ctr: 0.017, cvr: 0.024, value: 760, trend: 0.25 },
    { name: "Potansiyel Müşteri · Form", objective: "OUTCOME_LEADS", budget: 700, ctr: 0.013, cvr: 0.065, value: 0, trend: 0.1 },
    { name: "WhatsApp Mesaj", objective: "OUTCOME_ENGAGEMENT", budget: 500, ctr: 0.021, cvr: 0.055, value: 0, trend: 0.15, noBudget: true },
    { name: "Bilinirlik · Reels", objective: "OUTCOME_AWARENESS", budget: 300, ctr: 0.005, cvr: 0.002, value: 0, trend: -0.15, paused: true },
  ],
  tiktok: [
    { name: "Video · Trafik", objective: "TRAFFIC", budget: 600, ctr: 0.012, cvr: 0.008, value: 540, trend: 0.3 },
    { name: "Dönüşüm · Web Sitesi", objective: "WEB_CONVERSIONS", budget: 900, ctr: 0.01, cvr: 0.019, value: 690, trend: 0.4 },
    { name: "Spark Ads · Etkileşim", objective: "ENGAGEMENT", budget: 350, ctr: 0.016, cvr: 0.005, value: 480, trend: 0, paused: true },
  ],
};
const DUTCH_POSTCODES = new Map(NL_CITIES.map(([gm]) => [gm, Object.entries(NL_GEO.postcodes).filter(([, p]) => p[0] === gm && p[2] > 500).map(([pc, p]) => ({ code: `NL-${pc}`, name: `${pc} ${p[1]}`, weight: p[2] }))]));
const CPC_TRY: Record<Platform, number> = { google: 9, meta: 6, tiktok: 4 };
/** pazar … cumartesi */
const WEEKDAY = [0.86, 1.06, 1.08, 1.05, 1.02, 0.98, 0.88];
const EPOCH = Date.UTC(2026, 0, 1);

/** FNV-1a karmasından [0, 1) */
function rnd(...parts: (string | number)[]): number {
  let h = 0x811c9dc5;
  for (const ch of parts.join("|")) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}

/** Tam sayıyı ağırlıklara göre böler; parçaların toplamı daima `total` olur (en büyük kalan yöntemi). */
export function split(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (total * w) / sum);
  const out = exact.map(Math.floor);
  const order = exact.map((e, i) => [e - Math.floor(e), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const rest = total - out.reduce((a, b) => a + b, 0);
  for (let i = 0; i < rest; i++) out[order[i % order.length]![1]]!++;
  return out;
}

export function createDemoAdapter(account: DemoAccount, now: () => Date = () => new Date()): AdPlatformAdapter {
  const { platform, externalId } = account;
  const scale = account.currency === "TRY" ? 1 : 1 / 30;
  const templates = TEMPLATES[platform].map((t, i) => ({ ...t, id: `${externalId}-k${i + 1}`, size: 0.75 + rnd(externalId, i) * 0.6 }));
  /** Duraklatılmış kampanyanın durduğu gün: hesap no'daki oluşturma tarihinden 20 gün önce (sabit kalmalı). */
  const created = /(\d{4})(\d{2})(\d{2})/.exec(externalId);
  const pausedFrom = addDays(created ? `${created[1]}-${created[2]}-${created[3]}` : "2026-12-24", -20);

  const budgetOf = (t: (typeof templates)[number]) => Math.max(5, Math.round((t.budget * t.size * scale) / 5) * 5);

  function daily(from: string, to: string): RemoteDaily[] {
    const today = dateIn(account.timezone, now());
    const first = addDays(today, 1 - DEMO_DAYS);
    const out: RemoteDaily[] = [];
    for (const date of eachDate({ from: from > first ? from : first, to: to < today ? to : today })) {
      const day = Math.round((Date.parse(`${date}T00:00:00Z`) - EPOCH) / 86_400_000);
      const weekday = WEEKDAY[new Date(`${date}T00:00:00Z`).getUTCDay()]!;
      for (const t of templates) {
        if (t.paused && date >= pausedFrom) continue;
        const noise = (k: string, spread: number) => 1 - spread + rnd(t.id, date, k) * spread * 2;
        // Eğilim: yıl boyunca yavaş artış/azalış + mevsimsel dalga
        const growth = 1 + t.trend * Math.sin((day - 270) / 90) * 0.5 + 0.05 * Math.sin(day / 11);
        const spend = budgetOf(t) * Math.min(1.1, 0.82 * weekday * growth * noise("harcama", 0.1));
        const cpc = CPC_TRY[platform] * scale * (t.ctr > 0.08 ? 0.5 : 1) * noise("tbm", 0.14);
        const clicks = Math.max(1, Math.round(spend / cpc));
        const impressions = Math.max(clicks, Math.round(clicks / (t.ctr * noise("to", 0.12))));
        const expected = clicks * t.cvr * weekday * noise("donusum", 0.35);
        const conversions = Math.floor(expected) + (rnd(t.id, date, "kalan") < expected % 1 ? 1 : 0);
        out.push({
          campaignExternalId: t.id, date, impressions, clicks, costMicros: Math.round(spend * 100) * 10_000, conversions,
          conversionValue: Math.round(conversions * t.value * scale * noise("deger", 0.25) * 100) / 100,
        });
      }
    }
    return out;
  }

  /** İlçe toplamı = il toplamı = Hollanda satırı. Posta kodlarının bir kısmı gerçekte olduğu gibi bilinmez. */
  function dutch(date: string, countries: RemoteGeo[]): RemoteGeo[] {
    const home = countries.find((c) => c.code === "NL")!;
    const share = (r: RemoteGeo, level: RemoteGeo["level"], places: { code: string; name: string; weight: number }[]): RemoteGeo[] => {
      const w = places.map((p) => p.weight * (0.7 + 0.6 * rnd(externalId, p.code)) * (0.85 + 0.3 * rnd(externalId, p.code, date)));
      const [imp, clk, cost, conv] = [split(r.impressions, w), split(r.clicks, w), split(r.costMicros / 10_000, w), split(r.conversions ?? 0, w)];
      return places.map((p, i) => ({ date, level, code: p.code, name: p.name, impressions: imp[i]!, clicks: Math.min(clk[i]!, imp[i]!), costMicros: cost[i]! * 10_000, conversions: conv[i]! }));
    };
    const cities = share(home, "city", NL_CITIES.map(([code, weight]) => ({ code, name: NL_GEO.gemeenten.get(code)!.name, weight })));
    const provinces = new Map<string, RemoteGeo>();
    for (const c of cities) {
      const place = normalizeRegion(NL_GEO.gemeenten.get(c.code)!.province, "NL"), p = provinces.get(place.code);
      if (!p) provinces.set(place.code, { ...c, level: "region", ...place });
      else { p.impressions += c.impressions; p.clicks += c.clicks; p.costMicros += c.costMicros; p.conversions = (p.conversions ?? 0) + (c.conversions ?? 0); }
    }
    // Gerçek davranış: Meta ve TikTok ilçe ve posta kodu vermez, Meta il düzeyinde dönüşüm de vermez.
    const regions = [...provinces.values()].map((r) => (platform === "meta" ? { ...r, conversions: null } : r));
    if (platform !== "google") return [...countries, ...regions];
    const postals = cities.flatMap((c) => share(c, "postal", [
      ...DUTCH_POSTCODES.get(c.code)!, { code: "?NL:Bilinmeyen", name: "Bilinmeyen", weight: DUTCH_POSTCODES.get(c.code)!.reduce((n, p) => n + p.weight, 0) * 0.08 },
    ]));
    return [...countries, ...regions, ...cities, ...mergeGeo(postals)];
  }

  /** Ülke toplamı = kampanya toplamı; Türkiye illerinin toplamı = Türkiye satırı. */
  function geo(from: string, to: string): RemoteGeo[] {
    const totals = new Map<string, { impressions: number; clicks: number; cost: number; conversions: number }>();
    for (const r of daily(from, to)) {
      const t = totals.get(r.date) ?? { impressions: 0, clicks: 0, cost: 0, conversions: 0 };
      t.impressions += r.impressions; t.clicks += r.clicks; t.cost += r.costMicros / 10_000; t.conversions += r.conversions;
      totals.set(r.date, t);
    }
    const out: RemoteGeo[] = [];
    for (const [date, total] of totals) {
      const spread = (level: RemoteGeo["level"], entries: [string, number][], t: typeof total) => {
        const weights = entries.map(([code, w]) => w * (0.8 + 0.4 * rnd(externalId, code)) * (0.9 + 0.2 * rnd(externalId, code, date)));
        const [imp, clk, cost, conv] = [split(t.impressions, weights), split(t.clicks, weights), split(t.cost, weights), split(t.conversions, weights)];
        return entries.map(([code], i) => {
          const place = level === "country" ? normalizeCountry(code) : normalizeRegion(`TR-${code}`);
          return { date, level, ...place, impressions: imp[i]!, clicks: clk[i]!, costMicros: cost[i]! * 10_000, conversions: conv[i]! };
        });
      };
      if (isDutch(account)) { out.push(...dutch(date, spread("country", Object.entries(COUNTRIES_NL), total))); continue; }
      const countries = spread("country", Object.entries(COUNTRIES), total);
      const tr = countries.find((c) => c.code === "TR")!;
      const regions = spread("region", Object.entries(POPULATION).sort(([a], [b]) => a.localeCompare(b)), { ...tr, cost: tr.costMicros / 10_000 });
      // Gerçek Meta davranışı: bölge kırılımında dönüşüm yok.
      out.push(...countries, ...regions.map((r) => (platform === "meta" ? { ...r, conversions: null } : r)));
    }
    return out.filter((r) => r.impressions || r.clicks || r.costMicros || r.conversions);
  }

  return {
    platform,
    listAccounts: async () => [{ externalId, name: account.name, currency: account.currency, timezone: account.timezone }],
    fetchCampaigns: async () => templates.map((t): RemoteCampaign => ({
      externalId: t.id, name: t.name, status: t.paused ? "paused" : "active", objective: t.objective,
      dailyBudgetMicros: t.noBudget ? null : budgetOf(t) * 1_000_000,
      budgetExternalId: platform === "google" ? `${t.id}-b` : null, budgetShared: !!t.shared,
    })),
    fetchDaily: async (_id, r) => daily(r.from, r.to),
    fetchGeo: async (_id, r) => geo(r.from, r.to),
    setCampaignStatus: async () => {},
    setDailyBudget: async () => {},
  };
}

export const newDemoExternalId = (platform: Platform, unique: string, now = new Date()) =>
  `demo-${platform}-${now.toISOString().slice(0, 10).replaceAll("-", "")}-${unique}`;

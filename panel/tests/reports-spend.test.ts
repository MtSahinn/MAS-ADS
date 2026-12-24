import { beforeAll, describe, expect, it } from "vitest";
import { donutArcs } from "@/components/panel/spend-arcs";
import { t, type Db } from "@/lib/db";
import type { Platform } from "@/lib/db/schema";
import { pickCustomer } from "@/lib/customer-choice";
import { getMapAccounts } from "@/lib/reports/map";
import { getGeo } from "@/lib/reports/queries";
import { getSpend, type SpendReport } from "@/lib/reports/spend";
import { freshDb, makeCustomer } from "./helpers/db";

const range = { from: "2026-12-10", to: "2026-12-12" }, EUR = 1_000_000;
let db: Db, n = 0;
type Acc = { id: string; campaignId: string };

async function account(customerId: string, platform: Platform, currency = "EUR", source: "demo" | "live" = "live"): Promise<Acc> {
  const [a] = await db.insert(t.adAccounts).values({ customerId, platform, currency, externalId: `x${++n}`, name: `Hesap ${n}`, source }).returning();
  const [c] = await db.insert(t.campaigns).values({ adAccountId: a!.id, externalId: `c${n}`, name: `Kampanya ${n}`, status: "active" }).returning();
  return { id: a!.id, campaignId: c!.id };
}
const day = (x: Acc, cost: number, date = "2026-12-11", clicks = 10, conversions = 2) =>
  db.insert(t.dailyMetrics).values({ adAccountId: x.id, campaignId: x.campaignId, date, costMicros: cost * EUR, impressions: 100, clicks, conversions, conversionValue: 0 });
const region = (x: Acc, code: string, cost: number, over: Partial<typeof t.geoMetrics.$inferInsert> = {}) =>
  db.insert(t.geoMetrics).values({ adAccountId: x.id, date: "2026-12-11", level: "region", code, name: code, costMicros: cost * EUR, impressions: 1, clicks: 1, conversions: null, ...over });
const word = (x: Acc, keyword: string, cost: number, date = "2026-12-11") =>
  db.insert(t.keywordMetrics).values({ adAccountId: x.id, date, keyword, costMicros: cost * EUR, impressions: 10, clicks: 3, conversions: 0 });
const get = (businessId: string | null = null, currency: string | null = null, r = range) => getSpend(r, { businessId, currency });
const on = (r: SpendReport, p: Platform) => r.platforms.find((x) => x.platform === p)!;

describe("gerçek ve demo hesaplar birlikte", () => {
  let a: string, b: string, demo: string, bare: string;
  beforeAll(async () => {
    db = await freshDb();
    [a, b, demo, bare] = await Promise.all(["A", "B", "Örnek", "Boş"].map(async (name) => (await makeCustomer(db, { name })).id)) as [string, string, string, string];
    const g = await account(a, "google"), m = await account(a, "meta"), hidden = await account(a, "tiktok", "EUR", "demo");
    const g2 = await account(b, "google"), usd = await account(b, "linkedin", "USD"), d = await account(demo, "google", "EUR", "demo");
    await account(b, "meta");
    await day(g, 60); await day(m, 20, "2026-12-10", 0, 0); await day(m, 20, "2026-12-12", 5, 0); await day(g2, 100); await day(usd, 900);
    await day(hidden, 5000); await day(d, 7000);
    await day(g, 999, "2026-12-09"); await day(g, 999, "2026-12-13"); // dönem dışı
    const extra = await db.insert(t.campaigns).values(["K1", "K2", "K3"].map((name) => ({ adAccountId: m.id, externalId: name, name, status: "active" as const }))).returning();
    for (const [i, c] of extra.entries()) await day({ id: m.id, campaignId: c.id }, i + 1, "2026-12-11", 1, 0);
    // A: iki il Google'da eşit; Meta'da yarısı bilinmiyor. İlçe düzeyi il sıralamasına karışmaz.
    await region(g, "NL-ZH", 25); await region(g, "NL-NH", 25); await region(g, "NL-UT", 10); await region(m, "NL-UT", 6); await region(m, "?NL:Bilinmeyen", 40);
    await region(g, "GM0599", 500, { level: "city" });
    await region(g2, "?", 80); await region(g2, "NL-ZH", 20);
    await region(hidden, "TR-34", 5000); await region(d, "TR-06", 7000);
    for (const [i, k] of ["bir", "iki", "üç", "dört", "beş", "altı"].entries()) await word(g, k, 6 - i);
    await word(g, "bir", 4, "2026-12-12"); await word(g, "bir", 500, "2026-12-13"); await word(g2, "iki", 30); await word(d, "demo kelime", 7000);
  });

  it("harita: gerçek hesap varken demo girmez, tüm müşteriler birlikte gösterilir", async () => {
    expect(await getMapAccounts(null, range, null)).toEqual({ source: "live", excludedDemo: true, platforms: ["google", "linkedin", "meta"], currencies: ["USD", "EUR"] });
    expect(await getMapAccounts(a, range, "google")).toMatchObject({ currencies: ["EUR"], platforms: ["google", "meta"] });
    expect(await getMapAccounts(a, range, "tiktok")).toMatchObject({ currencies: [] });
    expect(await getMapAccounts(demo, range, null)).toMatchObject({ source: "demo", excludedDemo: false });
    expect(await getMapAccounts(bare, range, null)).toEqual({ source: null, excludedDemo: false, platforms: [], currencies: [] });
    const codes = async (customerId: string | null, source: "live" | "demo") => (await getGeo({ customerId, source, range, currency: "EUR" }, "region")).rows.map((r) => [r.code, r.costMicros / EUR]);
    expect(await codes(null, "live")).toEqual([["?", 80], ["NL-ZH", 45], ["?NL:Bilinmeyen", 40], ["NL-NH", 25], ["NL-UT", 16]]);
    expect(await codes(b, "live")).toEqual([["?", 80], ["NL-ZH", 20]]);
    expect(await codes(demo, "demo")).toEqual([["TR-06", 7000]]);
  });
  it("paylar, sıra ve toplam yalnızca gerçek hesaplardan", async () => {
    const r = await get();
    expect(r).toMatchObject({ currency: "USD", totalMicros: 900 * EUR, demo: false, excludedDemo: true, selected: null, notFound: false, lastSpend: null });
    const eur = await get(null, "EUR");
    expect(eur.platforms.map((p) => p.platform)).toEqual(["google", "meta", "tiktok", "linkedin", "ai"]);
    expect(eur.totalMicros).toBe(206 * EUR);
    expect(on(eur, "google")).toMatchObject({ costMicros: 160 * EUR, clicks: 20, conversions: 4, costPerConversion: 40 * EUR, status: "connected" });
    expect(on(eur, "google").share).toBeCloseTo(160 / 206);
    expect(eur.platforms.reduce((s, p) => s + p.share, 0)).toBeCloseTo(1);
    expect(on(eur, "meta").costPerConversion).toBeNull();
  });
  it("para birimleri toplanmaz, geçersiz istek en yüksek harcamaya düşer", async () => {
    const r = await get(null, "GBP");
    expect(r.currency).toBe("USD");
    expect(r.currencies).toEqual([{ currency: "USD", costMicros: 900 * EUR }, { currency: "EUR", costMicros: 206 * EUR }]);
    expect(r.all.lines).toEqual(r.currencies);
  });
  it("bağlı değil, başka para birimi ve sıfır harcama ayrı durumlardır", async () => {
    const r = await get(b, "EUR");
    expect(r.platforms.map((p) => [p.platform, p.status, p.costMicros])).toEqual([
      ["google", "connected", 100 * EUR], ["meta", "connected", 0], ["tiktok", "none", 0], ["linkedin", "other", 0], ["ai", "none", 0]]);
    expect(on(r, "linkedin").otherCurrencies).toEqual(["USD"]);
    expect(on(await get(a), "tiktok").status).toBe("none"); // yalnızca demo hesabı var
  });
  it("işletme seçimi her sayıyı daraltır", async () => {
    const r = await get(b, "EUR");
    expect(r).toMatchObject({ totalMicros: 100 * EUR, selected: { id: b, name: "B" }, excludedDemo: false });
    expect(on(r, "google").keywords).toEqual({ rows: [{ name: "iki", costMicros: 30 * EUR, clicks: 3 }], restMicros: 70 * EUR });
    expect(await get(crypto.randomUUID(), "EUR")).toMatchObject({ notFound: true, selected: null, totalMicros: 206 * EUR });
  });
  it("demo işletme seçilince kendi verisini demo olarak gösterir", async () => {
    expect(await get(demo)).toMatchObject({ demo: true, excludedDemo: false, totalMicros: 7000 * EUR, provinces: { rows: [{ code: "TR-06" }] } });
    const both = await get(a);
    expect(both).toMatchObject({ demo: false, excludedDemo: true, totalMicros: 106 * EUR });
    expect(both.businesses.map((x) => [x.name, x.demo, x.hasAccounts])).toEqual([["A", false, true], ["B", false, true], ["Boş", false, false], ["Örnek", true, true]]);
    expect(JSON.stringify(await get(null, "EUR"))).not.toContain("demo kelime");
  });
  it("en çok harcanan il: eşitlik, bilinmeyen kod ve konum vermeyen platform", async () => {
    const r = await get(a);
    // Hepsi: Güney Hollanda 25, Kuzey Hollanda 25, Utrecht 16. "?" en yüksek olsa da il değildir.
    expect(r.provinces.rows.map((p) => [p.code, p.costMicros / EUR])).toEqual([["NL-NH", 25], ["NL-ZH", 25], ["NL-UT", 16]]);
    expect(r.provinces.tied).toBe(1);
    expect(r.provinces.unknownShare).toBeCloseTo(40 / 106);
    expect(on(r, "meta").provinces).toMatchObject({ rows: [{ code: "NL-UT" }], tied: 0, reported: true });
    expect(on(r, "ai").provinces).toEqual({ rows: [], tied: 0, reported: false, unknownShare: 0 });
    expect((await get(b, "USD")).provinces).toMatchObject({ rows: [], reported: false, unknownShare: 1 });
  });
  it("anahtar kelimeler: ilk beş, kalan tüm kelimelerin toplamından", async () => {
    const k = on(await get(a), "google").keywords!;
    expect(k.rows.map((x) => [x.name, x.costMicros / EUR])).toEqual([["bir", 10], ["iki", 5], ["üç", 4], ["dört", 3], ["beş", 2]]);
    expect(k.restMicros).toBe((60 - 25) * EUR); // altıncı kelimenin 1 € tutarı da düşülür
    const all = on(await get(null, "EUR"), "google").keywords!;
    expect(all.rows[0]).toEqual({ name: "iki", costMicros: 35 * EUR, clicks: 6 });
  });
  it("diğer platformlarda en çok harcayan üç kampanya", async () => {
    const m = on(await get(a), "meta");
    expect(m.keywords).toBeNull();
    expect(m.campaigns.map((c) => c.costMicros / EUR)).toEqual([40, 3, 2]);
  });
  it("harcama yoksa son harcama dönemini söyler", async () => {
    const r = await get(a, null, { from: "2026-12-20", to: "2026-12-22" });
    expect(r).toMatchObject({ totalMicros: 0, currency: "EUR", lastSpend: { from: "2026-12-09", to: "2026-12-13" } });
    expect(on(r, "google")).toMatchObject({ status: "connected", share: 0, keywords: null });
    expect(await get(bare)).toMatchObject({ currency: null, totalMicros: 0, lastSpend: null });
  });
});

describe("yalnızca demo hesaplar", () => {
  beforeAll(async () => {
    db = await freshDb();
    const c = await makeCustomer(db, { name: "Örnek" });
    await day(await account(c.id, "google", "TRY", "demo"), 50);
  });
  it("tümü demo toplamıdır ve öyle işaretlenir", async () => {
    expect(await get()).toMatchObject({ demo: true, excludedDemo: false, totalMicros: 50 * EUR, all: { demo: true } });
  });
});

it("müşteri seçimi yalnızca var olan müşteriyi kabul eder", () => {
  const mine = { id: crypto.randomUUID(), name: "A" };
  expect(pickCustomer([mine], mine.id)).toBe(mine);
  for (const v of [undefined, null, "", "1", "' or 1=1", [mine.id], crypto.randomUUID()]) expect(pickCustomer([mine], v)).toBeNull();
});

describe("halka dilimleri", () => {
  it("sıfır ve boş değerler", () => {
    expect(donutArcs([0, 0], 100, 10)).toEqual([null, null]);
    expect(donutArcs([5, 0], 100, 10)[1]).toBeNull();
    expect(donutArcs([5, 0], 100, 10)[0]!.match(/A/g)).toHaveLength(4); // tam halka
  });
  it("çok küçük pay da çizilir, hiçbir yol bozuk sayı içermez", () => {
    const arcs = donutArcs([1, 1e9, 0, 3e8, 1], 256, 30);
    expect(arcs.filter(Boolean)).toHaveLength(4);
    expect(arcs.join("")).not.toMatch(/NaN|Infinity/);
    expect(arcs[0]).not.toBe(arcs[4]);
  });
});

import { beforeAll, describe, expect, it } from "vitest";
import { t, type Db } from "@/lib/db";
import type { Platform } from "@/lib/db/schema";
import { buildAttention, getOverview } from "@/lib/reports/overview";
import { getAccounts, getCampaigns, getCurrencies, getDaily, getGeo, getPlatformSplit, getTotals, pickCurrency } from "@/lib/reports/queries";
import { previousRange } from "@/lib/reports/range";
import { freshDb, makeCustomer } from "./helpers/db";

const range = { from: "2026-12-10", to: "2026-12-12" };
const TL = 1_000_000;
let db: Db, a: string, b: string;
let n = 0;

async function account(customerId: string, platform: Platform, currency: string, over: Partial<typeof t.adAccounts.$inferInsert> = {}) {
  const [row] = await db.insert(t.adAccounts).values({ customerId, platform, currency, externalId: `x${++n}`, name: `Hesap ${n}`, source: "demo", lastSyncAt: new Date("2026-12-12T20:00:00Z"), ...over }).returning();
  const [camp] = await db.insert(t.campaigns).values({ adAccountId: row!.id, externalId: `c${n}`, name: `Kampanya ${n}`, status: "active", dailyBudgetMicros: 5 * TL }).returning();
  return { id: row!.id, campaignId: camp!.id };
}
const day = (x: { id: string; campaignId: string }, date: string, cost: number, impressions: number, clicks: number, conversions = 0, conversionValue = 0) =>
  db.insert(t.dailyMetrics).values({ adAccountId: x.id, campaignId: x.campaignId, date, costMicros: cost * TL, impressions, clicks, conversions, conversionValue });
const region = (x: { id: string }, code: string, cost: number, conversions: number | null, date = "2026-12-10", level: "region" | "country" = "region") =>
  db.insert(t.geoMetrics).values({ adAccountId: x.id, date, level, code, name: code, costMicros: cost * TL, impressions: 100, clicks: 10, conversions });

beforeAll(async () => {
  db = await freshDb();
  a = (await makeCustomer(db, { name: "A" })).id;
  b = (await makeCustomer(db, { name: "B" })).id;
  const g = await account(a, "google", "TRY"), m = await account(a, "meta", "TRY", { lastSyncError: "token süresi doldu" }), u = await account(a, "tiktok", "USD");
  const other = await account(b, "google", "TRY");
  await day(g, "2026-12-10", 100, 1000, 10, 2, 400);
  await day(g, "2026-12-12", 300, 1000, 90, 3, 600);
  await day(m, "2026-12-12", 100, 2000, 0, 0, 0);
  await day(g, "2026-12-09", 50, 500, 5, 1, 0); // önceki dönemin son günü
  await day(g, "2026-12-07", 50, 500, 5, 1, 0); // önceki dönemin ilk günü
  await day(g, "2026-12-06", 999, 1, 1, 1, 0); // iki dönemin de dışında
  await day(g, "2026-12-13", 999, 1, 1, 1, 0);
  await day(u, "2026-12-11", 7, 70, 7, 0, 0);
  await day(other, "2026-12-11", 5000, 9999, 999, 99, 1);
  await region(g, "TR-34", 80, 4); await region(m, "TR-34", 40, null);
  await region(g, "TR-06", 20, 0); await region(m, "TR-35", 30, null);
  await region(m, "?:Bilinmeyen", 9, null); await region(other, "TR-01", 777, 7);
  await region(g, "TR", 100, 5, "2026-12-10", "country");
});

const scope = () => ({ customerId: a, range, currency: "TRY" });

describe("toplamlar", () => {
  it("oranlar toplamlardan hesaplanır", async () => {
    const r = await getTotals(scope());
    expect(r).toMatchObject({ costMicros: 500 * TL, impressions: 4000, clicks: 100, conversions: 5, conversionValue: 1000, hasData: true });
    expect(r.ctr).toBeCloseTo(0.025);
    expect(r.cpc).toBe(5 * TL);
    expect(r.costPerConversion).toBe(100 * TL);
    expect(r.roas).toBe(2);
  });
  it("önceki dönem sınırları iki uçta da doğrudur", async () => {
    expect(await getTotals({ ...scope(), range: previousRange(range) })).toMatchObject({ costMicros: 100 * TL, conversions: 2 });
  });
  it("para birimleri ayrı kalır", async () => {
    expect(await getCurrencies(a, range)).toEqual([{ currency: "TRY", costMicros: 500 * TL }, { currency: "USD", costMicros: 7 * TL }]);
    expect((await getTotals({ ...scope(), currency: "USD" })).costMicros).toBe(7 * TL);
    expect(await getCurrencies(a, range, "tiktok")).toHaveLength(1);
    expect(pickCurrency(await getCurrencies(a, range), "EUR")).toBe("TRY");
    expect(pickCurrency([], "TRY")).toBeNull();
  });
  it("veri yoksa sıfır ve null oran", async () => {
    expect(await getTotals({ ...scope(), currency: "USD", platform: "google" })).toMatchObject({ costMicros: 0, ctr: null, roas: null, hasData: false });
  });
  it("platform kırılımı ve filtresi", async () => {
    const p = await getPlatformSplit(scope());
    expect(p.map((x) => [x.platform, x.costMicros])).toEqual([["google", 400 * TL], ["meta", 100 * TL]]);
    expect(p[1]).toMatchObject({ cpc: null, costPerConversion: null, ctr: 0 });
    expect((await getTotals({ ...scope(), platform: "meta" })).costMicros).toBe(100 * TL);
  });
});

it("eksik günler sıfırla dolar", async () => {
  const d = await getDaily(scope());
  expect(d.map((x) => [x.date, x.costMicros, x.ctr])).toEqual([["2026-12-10", 100 * TL, 0.01], ["2026-12-11", 0, null], ["2026-12-12", 400 * TL, 0.03]]);
});

it("kampanya listesi verisizleri gösterir, veri olmayan silinmişleri gizler", async () => {
  const c = await makeCustomer(db, { name: "K" });
  const k = await account(c.id, "google", "TRY");
  await db.insert(t.campaigns).values([
    { adAccountId: k.id, externalId: "p", name: "Duran", status: "paused" }, { adAccountId: k.id, externalId: "r", name: "Silinmiş", status: "removed" }]);
  const rows = await getCampaigns({ ...scope(), customerId: c.id });
  expect(rows.map((r) => r.name).sort()).toEqual([expect.stringMatching(/^Kampanya/), "Duran"].sort());
  expect(rows[0]).toMatchObject({ costMicros: 0, ctr: null, demo: true });
});

describe("bölgeler", () => {
  it("null dönüşümü 0'dan ayırır, kısmi toplamı işaretler", async () => {
    const g = await getGeo(scope(), "region");
    const by = Object.fromEntries(g.rows.map((r) => [r.code, r]));
    expect(by["TR-34"]).toMatchObject({ costMicros: 120 * TL, conversions: 4, conversionsPartial: true });
    expect(by["TR-06"]).toMatchObject({ conversions: 0, conversionsPartial: false });
    expect(by["TR-35"]).toMatchObject({ conversions: null, conversionsPartial: false, costPerConversion: null });
    expect(g.withoutConversions).toEqual(["meta"]);
    expect(g.withConversions).toEqual(["google"]);
  });
  it("eşleşmeyen bölge korunur, düzeyler karışmaz", async () => {
    const g = await getGeo(scope(), "region");
    expect(g.rows.find((r) => r.code === "?:Bilinmeyen")?.costMicros).toBe(9 * TL);
    expect(g.rows.some((r) => r.code === "TR")).toBe(false);
    expect((await getGeo(scope(), "country")).rows.map((r) => r.code)).toEqual(["TR"]);
  });
});

it("ilçe ve mahalle satırı üst birimlerini taşır", async () => {
  const c = await makeCustomer(db, { name: "Hollanda" });
  const [acct] = await db.insert(t.adAccounts).values({ customerId: c.id, platform: "google", currency: "TRY", externalId: "nl-1", name: "NL", source: "demo" }).returning();
  const row = (level: "city" | "postal", code: string) => ({ adAccountId: acct!.id, date: range.to, level, code, name: code, impressions: 10, clicks: 1, costMicros: TL, conversions: 0 });
  await db.insert(t.geoMetrics).values([row("city", "GM0599"), row("postal", "NL-3011"), row("postal", "?NL:Bilinmeyen")]);
  const s = { ...scope(), customerId: c.id };
  expect((await getGeo(s, "city")).rows[0]).toMatchObject({ parents: ["NL-ZH"], place: "Zuid-Holland" });
  const postal = await getGeo(s, "postal");
  expect(postal.platforms).toEqual(["google"]);
  expect(Object.fromEntries(postal.rows.map((r) => [r.code, [r.parents, r.place]]))).toEqual({ "NL-3011": [["GM0599", "NL-ZH"], "Rotterdam"], "?NL:Bilinmeyen": [[], null] });
});

it("Türkiye ilçesi ilini taşır; ilçesi belirsiz kaydın da ili bilinir", async () => {
  const c = await makeCustomer(db, { name: "Türkiye" });
  const [acct] = await db.insert(t.adAccounts).values({ customerId: c.id, platform: "google", currency: "TRY", externalId: "tr-1", name: "TR", source: "demo" }).returning();
  const codes = ["TR-34-kadikoy", "?TR-34:İstanbul (ilçesi belirsiz)", "?TR:Bilinmeyen"];
  await db.insert(t.geoMetrics).values(codes.map((code) => ({ adAccountId: acct!.id, date: range.to, level: "city" as const, code, name: code, impressions: 10, clicks: 1, costMicros: TL, conversions: 0 })));
  const { rows } = await getGeo({ ...scope(), customerId: c.id }, "city");
  expect(codes.map((code) => { const r = rows.find((x) => x.code === code)!; return [r.parents, r.place]; })).toEqual([[["TR-34"], "İstanbul"], [["TR-34"], "İstanbul"], [[], null]]);
});

it("başka müşterinin verisi hiçbir sorguda görünmez", async () => {
  const s = scope();
  const all = JSON.stringify(await Promise.all([getTotals(s), getDaily(s), getPlatformSplit(s), getCampaigns(s), getGeo(s, "region"), getAccounts(a, true), getCurrencies(a, range)]));
  expect(all).not.toContain("5000000000");
  expect(all).not.toContain("777000000");
  expect(all).not.toContain("TR-01");
  const mine = new Set((await getAccounts(a, false)).map((x) => x.id));
  expect(mine.size).toBe(3);
  expect((await getAccounts(b, false)).every((x) => !mine.has(x.id))).toBe(true);
  expect((await getCampaigns(s)).every((c) => c.costMicros !== 5000 * TL)).toBe(true);
});

it("teknik hata metni müşteriye verilmez", async () => {
  const [forClient, forAdmin] = [await getAccounts(a, false), await getAccounts(a, true)];
  expect(JSON.stringify(forClient)).not.toContain("token");
  expect(forClient.find((x) => x.platform === "meta")).toMatchObject({ syncFailed: true, syncError: null });
  expect(forAdmin.find((x) => x.platform === "meta")?.syncError).toBe("token süresi doldu");
});

it("yönetici özeti para birimlerini ayırır ve uyarıları üretir", async () => {
  const quiet = await makeCustomer(db, { name: "Sessiz" });
  const q = await account(quiet.id, "google", "TRY", { lastSyncAt: new Date("2026-12-19T20:00:00Z") });
  await day(q, "2026-11-01", 310, 10, 10, 0, 0); // geçen ayın ilk günü: tam ay verisi var
  await day(q, "2026-12-05", 190, 10, 10, 0, 0);
  const dear = await makeCustomer(db, { name: "Pahalı" });
  const d = await account(dear.id, "google", "TRY", { lastSyncAt: new Date("2026-12-19T20:00:00Z") });
  await day(d, "2026-12-08", 100, 10, 10, 10, 0);
  await day(d, "2026-12-11", 100, 10, 10, 5, 0);
  await day(d, "2026-12-19", 1, 10, 10, 5, 0);
  const passive = await makeCustomer(db, { name: "Pasif", active: false });
  await account(passive.id, "google", "TRY", { lastSyncError: "kapalı" });

  const o = await getOverview(range, "2026-12-20");
  const A = o.find((x) => x.id === a)!;
  expect(A.lines.map((l) => [l.currency, l.current.costMicros, l.previous.costMicros])).toEqual([["TRY", 500 * TL, 100 * TL], ["USD", 7 * TL, 0]]);
  expect(A.lines[0]!.pace!.lastMonthMicros).toBeNull();
  expect(o.find((x) => x.id === quiet.id)!.lines[0]!.pace).toMatchObject({ spentMicros: 190 * TL, projectedMicros: 310 * TL, lastMonthMicros: 310 * TL });

  const att = buildAttention(o, range, new Date("2026-12-20T09:00:00Z"));
  const kinds = (id: string) => att.filter((x) => x.customerId === id).map((x) => x.kind);
  expect(kinds(a)).toContain("sync");
  expect(kinds(quiet.id)).toEqual(["no-spend"]);
  expect(kinds(dear.id)).toEqual(["cpa"]);
  expect(kinds(passive.id)).toEqual([]);
});

import { describe, expect, test } from "vitest";
import { createDemoAdapter } from "@/lib/ads/demo";
import { mergeGeo, normalizeCountry, normalizeRegion } from "@/lib/ads/regions";
import nl from "@/lib/geo/nl.json";
import turkey from "@/lib/geo/turkey.json";

const provinces = turkey.locations as { code: string; name: string }[];
const ascii = (s: string) => s.replace(/ı/g, "i").replace(/İ/g, "I").normalize("NFD").replace(/\p{M}/gu, "");

test("81 ilin tümü her yazımda eşleşir", () => {
  expect(provinces).toHaveLength(81);
  for (const { code, name } of provinces) {
    for (const v of [name, name.toLocaleUpperCase("tr"), name.toLocaleLowerCase("tr"), name.toUpperCase(), name.toLowerCase(), ascii(name), ascii(name).toUpperCase(), ascii(name).toLowerCase(), name.normalize("NFD"), `${ascii(name)} Province`, `${name} ili`, `${ascii(name)}, Turkey`, code]) {
      expect(normalizeRegion(v), v).toEqual({ code, name });
    }
  }
});
test.each([
  ["Istanbul Province", "TR-34"], ["Afyon", "TR-03"], ["İçel", "TR-33"], ["ICEL", "TR-33"], ["Urfa", "TR-63"], ["Şanlı Urfa", "TR-63"], ["Maraş", "TR-46"], ["K. Maraş", "TR-46"], ["K.MARAS", "TR-46"],
  ["Kahraman Maraş", "TR-46"], ["Antep", "TR-27"], ["Izmit", "TR-41"], ["İZMİT", "TR-41"], ["Province of Izmir", "TR-35"], ["Hakkari", "TR-30"], ["Adapazarı", "TR-54"], ["Antakya", "TR-31"],
])("%s → %s", (raw, code) => expect(normalizeRegion(raw).code).toBe(code));
test("eşleşmeyen atılmaz; başka ülkenin bölgesi Türkiye iliyle karışmaz", () => {
  expect(normalizeRegion("Bavaria")).toEqual({ code: "?:Bavaria", name: "Bavaria" });
  expect(normalizeRegion(null).code).toBe("?:Bilinmeyen");
  expect(normalizeRegion("Van", "US").code).toBe("?:Van");
  expect(normalizeCountry("tr")).toEqual({ code: "TR", name: "Türkiye" });
  expect(normalizeCountry("UK").code).toBe("GB");
  expect(normalizeCountry("unknown").code).toBe("?:unknown");
});
test("Hollanda illeri İngilizce ve Felemenkçe adla eşleşir, başka ülkeyle karışmaz", () => {
  expect(nl.provinces).toHaveLength(12);
  for (const [code, name] of nl.provinces) for (const v of [name, name!.toUpperCase(), code]) expect(normalizeRegion(v, "NL"), v).toEqual({ code, name });
  for (const [raw, code] of [["North Holland", "NL-NH"], ["South Holland", "NL-ZH"], ["North Brabant", "NL-NB"], ["Friesland", "NL-FR"], ["Fryslân", "NL-FR"]] as const) expect(normalizeRegion(raw).code).toBe(code);
  expect(normalizeRegion("Limburg", "BE").code).toBe("?:Limburg");
});
test("Hollanda listesi tutarlı: her posta kodu ve Google yeri var olan bir ilçeye bağlı", () => {
  const known = new Set(nl.gemeenten.map((g) => g[0]));
  expect(known.size).toBe(342);
  const postcodes = Object.entries(nl.postcodes as unknown as Record<string, [string, string, number]>);
  expect(postcodes.length).toBeGreaterThan(4000);
  expect(postcodes.filter(([pc, [gm, name]]) => !/^\d{4}$/.test(pc) || !known.has(gm) || !name)).toEqual([]);
  expect(Object.values(nl.google).filter((gm) => !known.has(gm))).toEqual([]);
});
test("birleştirme: null + null null kalır", () => {
  const r = (code: string, conversions: number | null) => ({ date: "2026-12-01", level: "region" as const, code, name: code, impressions: 1, clicks: 1, costMicros: 1, conversions });
  expect(mergeGeo([r("a", null), r("a", null), r("b", 1), r("b", 2)]).map((x) => [x.impressions, x.conversions])).toEqual([[2, null], [2, 3]]);
});

describe("demo", () => {
  const now = () => new Date("2026-12-24T10:00:00Z");
  const make = (platform: "google" | "meta" | "tiktok", currency = "TRY") => createDemoAdapter({ platform, externalId: `demo-${platform}-20261224-x`, name: "D", currency, timezone: "Europe/Istanbul" }, now);
  const all = { from: "2020-01-01", to: "2030-01-01" };
  test.each(["google", "meta"] as const)("Hollanda hesabı, %s: her düzey bir üsttekiyle aynı toplamı verir", async (platform) => {
    const a = createDemoAdapter({ platform, externalId: `demo-${platform}-20261224-nl`, name: "D", currency: "EUR", timezone: "Europe/Amsterdam" }, now);
    const range = { from: "2026-12-01", to: "2026-12-10" };
    const [daily, geo] = [await a.fetchDaily("x", range), await a.fetchGeo("x", range)];
    const at = (l: string) => geo.filter((g) => g.level === l), cost = (rows: { costMicros: number }[]) => rows.reduce((n, r) => n + r.costMicros, 0);
    const home = cost(at("country").filter((c) => c.code === "NL"));
    expect(cost(at("country"))).toBe(cost(daily));
    expect(cost(at("region"))).toBe(home);
    for (const l of ["city", "postal"]) platform === "google" ? expect(cost(at(l))).toBe(home) : expect(at(l)).toEqual([]);
    expect(at("region").every((r) => /^NL-[A-Z]{2}$/.test(r.code))).toBe(true);
  });
  test("aynı girdi aynı sonucu verir ve 120 günü kapsar", async () => {
    const a = await make("google").fetchDaily("x", all);
    expect(a).toEqual(await make("google").fetchDaily("x", all));
    const dates = [...new Set(a.map((d) => d.date))];
    expect([dates.length, dates[0], dates.at(-1)]).toEqual([120, "2026-08-27", "2026-12-24"]);
    expect(a.every((d) => d.clicks <= d.impressions && d.costMicros > 0)).toBe(true);
  });
  test.each(["google", "meta", "tiktok"] as const)("%s: ülke toplamı kampanya toplamına, il toplamı Türkiye'ye eşit", async (p) => {
    const a = make(p, "EUR");
    const range = { from: "2026-12-01", to: "2026-12-20" };
    const [daily, geo] = [await a.fetchDaily("x", range), await a.fetchGeo("x", range)];
    const region = geo.filter((g) => g.level === "region"), country = geo.filter((g) => g.level === "country");
    for (const k of ["impressions", "clicks", "costMicros"] as const) {
      const sum = (rows: Record<typeof k, number>[]) => rows.reduce((s, r) => s + r[k], 0);
      expect(sum(country)).toBe(sum(daily));
      expect(sum(region)).toBe(sum(country.filter((c) => c.code === "TR")));
    }
    expect(new Set(region.map((r) => r.code)).size).toBe(81);
    expect(region.every((r) => (p === "meta" ? r.conversions === null : r.conversions !== null))).toBe(true);
    expect(geo.every((r) => r.clicks <= r.impressions)).toBe(true);
  });
});

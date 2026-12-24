import { describe, expect, test } from "vitest";
import { levelOf, startIn, startPlace, type StartReports } from "@/lib/geo/start";

type R = [code: string, clicks: number, impressions?: number, cost?: number];
const rows = (list: R[], parent = false) => ({ rows: list.map(([code, clicks, impressions = 100, cost = 0]) => ({ code, clicks, impressions, costMicros: cost, parents: parent ? [code.slice(0, 5)] : [] })) });
const make = (region: R[], city: R[] = [], country: R[] = []): StartReports => ({ country: rows(country), region: rows(region), city: rows(city, true), postal: rows([]) });
const KADIKOY: R = ["TR-34-kadikoy", 5];
const provinces = { scope: null, detail: "region" }, istanbul = { scope: "TR-34", detail: "city" };

describe("haritanın açılış yeri", () => {
  test.each<[string, R[], R[], object]>([
    ["birden çok ilde tıklama: iller", [["TR-34", 5], ["TR-06", 1]], [KADIKOY], provinces],
    ["tek ilde tıklama: o ilin ilçeleri", [["TR-34", 5]], [KADIKOY], istanbul],
    ["öbür ilde yalnızca gösterim varsa istisna sürer", [["TR-34", 5], ["TR-06", 0, 900]], [KADIKOY], istanbul],
    ["yeri bilinmeyen tıklama başka yerdir", [["TR-34", 5], ["?:Bilinmeyen", 1]], [KADIKOY], provinces],
    ["yeri bilinmeyen gösterim tıklama varken engel değildir", [["TR-34", 5], ["?:Bilinmeyen", 0]], [KADIKOY], istanbul],
    ["hiç tıklama yok, tek ilde gösterim: ilçeler", [["TR-34", 0], ["TR-06", 0, 0]], [KADIKOY], istanbul],
    ["hiç tıklama yok, iki ilde gösterim: iller", [["TR-34", 0], ["TR-06", 0]], [KADIKOY], provinces],
    ["ilçe verisi yok: iller", [["TR-34", 5]], [], provinces],
    ["ilçe verisi başka ilde: iller", [["TR-34", 5]], [["TR-06-cankaya", 5]], provinces],
    ["yalnızca belirsiz ilçe: iller", [["TR-34", 5]], [["?TR-34:İstanbul", 5]], provinces],
    ["başka ülkenin ili sayılmaz", [["TR-34", 5], ["NL-ZH", 9]], [KADIKOY], istanbul],
    ["veri yok: iller", [], [], provinces],
  ])("%s", (_n, region, city, expected) => expect(startIn(make(region, city), "tr")).toEqual(expected));

  test("en çok harcanan ülke açılır", () => {
    const region: R[] = [["TR-34", 5], ["NL-ZH", 5], ["NL-NH", 5]];
    expect(startPlace(make(region, [KADIKOY], [["TR", 1, 1, 10], ["NL", 9, 9, 5]]))).toEqual({ view: "tr", ...istanbul });
    expect(startPlace(make(region, [KADIKOY], [["TR", 1, 1, 10], ["NL", 9, 9, 50]]))).toEqual({ view: "nl", ...provinces });
    expect(startPlace(make(region, [], [["DE", 1, 1, 90], ["NL", 9, 9, 50], ["?:x", 1, 1, 999]])).view).toBe("world");
  });
  test("ülke satırı yoksa illerin toplamı, hiç veri yoksa Hollanda", () => {
    expect(startPlace(make([["TR-34", 1, 1, 30], ["TR-06", 1, 1, 30], ["NL-ZH", 1, 1, 50]])).view).toBe("tr");
    expect(startPlace(make([]))).toEqual({ view: "nl", ...provinces });
  });
  test("kodun düzeyi", () => {
    expect(["TR-34", "TR-34-kadikoy", "NL-ZH", "?TR-34:x"].map((c) => levelOf("tr", c))).toEqual(["region", "city", null, null]);
    expect(["NL-ZH", "GM0599", "NL-3011", "TR-34"].map((c) => levelOf("nl", c))).toEqual(["region", "city", "postal", null]);
  });
});

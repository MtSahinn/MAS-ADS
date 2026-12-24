import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatMicros, formatNumber, formatPercent, parseMoneyToMicros } from "@/lib/reports/format";
import { change, withRatios } from "@/lib/reports/metrics";
import { monthPace } from "@/lib/reports/overview";
import { dayCount, listDays, MAX_RANGE_DAYS, parseFilters, presetRange, previousRange, todayInIstanbul } from "@/lib/reports/range";
import { naturalScale, RAMP, ZERO_FILL } from "@/lib/reports/scale";

describe("tarih aralığı", () => {
  it("bugünü İstanbul saatine göre bulur", () => {
    expect(todayInIstanbul(new Date("2026-12-31T21:30:00Z"))).toBe("2027-01-01");
    expect(todayInIstanbul(new Date("2026-12-31T20:59:00Z"))).toBe("2026-12-31");
  });
  it("ay kısayolları yıl sınırını ve artık yılı doğru geçer", () => {
    expect(presetRange("gecen-ay", "2027-01-10")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(presetRange("bu-ay", "2027-01-01")).toEqual({ from: "2027-01-01", to: "2027-01-01" });
    expect(presetRange("gecen-ay", "2028-03-31")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });
  it("son 7 gün tamamlanmış 7 gündür", () => {
    const r = presetRange("7", "2027-01-03");
    expect(r).toEqual({ from: "2026-12-27", to: "2027-01-02" });
    expect(dayCount(r)).toBe(7);
  });
  it("önceki dönem eşit uzunlukta ve bitişiktir", () => {
    const r = { from: "2027-01-01", to: "2027-01-31" };
    const p = previousRange(r);
    expect(p).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(dayCount(p)).toBe(dayCount(r));
    expect(previousRange({ from: "2026-03-01", to: "2026-03-01" })).toEqual({ from: "2026-02-28", to: "2026-02-28" });
  });
  it("listDays iki ucu da içerir", () => expect(listDays({ from: "2026-12-30", to: "2027-01-02" })).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]));
});

describe("parseFilters", () => {
  const today = "2026-12-24";
  it("bozuk parametrelerde güvenli varsayılana düşer", () => {
    const f = parseFilters({ aralik: ["7", "30"], platform: "'; drop table", para: "try" }, today);
    expect(f).toMatchObject({ preset: "30", platform: null, currency: null, range: presetRange("30", today) });
    for (const [baslangic, bitis] of [["2026-02-30", "2026-03-02"], ["2026-12-10", "2026-12-01"], ["2027-05-01", "2027-06-01"], [undefined, "2026-01-01"], ["x", "y"]])
      expect(parseFilters({ aralik: "ozel", baslangic, bitis }, today).preset).toBe("30");
  });
  it("aralığı sınırlar ve geleceği bugüne çeker", () => {
    const long = parseFilters({ aralik: "ozel", baslangic: "2020-01-01", bitis: "2026-12-01" }, today);
    expect(dayCount(long.range)).toBe(MAX_RANGE_DAYS);
    expect(long.range.to).toBe("2026-12-01");
    expect(long.notice).toBeTruthy();
    expect(parseFilters({ aralik: "ozel", baslangic: "2026-12-20", bitis: "2027-02-01" }, today).range.to).toBe(today);
  });
  it("geçerli değerleri korur", () => expect(parseFilters({ aralik: "gecen-ay", platform: "meta", para: "USD" }, today)).toMatchObject({ preset: "gecen-ay", platform: "meta", currency: "USD" }));
});

describe("ölçüler ve biçim", () => {
  it("sıfıra bölme null, ekranda — olur", () => {
    const m = withRatios({ costMicros: 0, impressions: 0, clicks: 0, conversions: 0, conversionValue: 0 });
    expect([m.ctr, m.cpc, m.costPerConversion, m.roas]).toEqual([null, null, null, null]);
    expect(formatMicros(m.cpc, "TRY")).toBe("—");
    expect(change(5, 0)).toBeNull();
  });
  it("Türkçe biçim", () => {
    expect(formatMicros(1_234_567_000_000, "TRY")).toBe("₺1.234.567");
    expect(formatMicros(12_500_000, "TRY")).toBe("₺12,50");
    expect(formatPercent(0.0345)).toBe("%3,45");
    expect(formatNumber(1234.56, { digits: 1 })).toBe("1.234,6");
  });
  it("bütçe girişini Türkçe okur", () => {
    expect(parseMoneyToMicros("1.250,50")).toBe(1_250_500_000);
    expect(parseMoneyToMicros("1.250")).toBe(1_250_000_000);
    expect(parseMoneyToMicros("1250.5")).toBe(1_250_500_000);
    expect(parseMoneyToMicros("₺ 300")).toBe(300_000_000);
    for (const bad of ["", "0", "-5", "abc", "1.25,000", "1,2,3", "1e5"]) expect(parseMoneyToMicros(bad)).toBeNull();
  });
  it("ay sonu tahmini tamamlanan günlerden hesaplanır", () => {
    expect(monthPace(0, null, "2026-12-01")).toBeNull();
    expect(monthPace(100, null, "2026-12-11")).toMatchObject({ elapsedDays: 10, monthDays: 31, projectedMicros: 310 });
  });
});

describe("harita ölçeği", () => {
  it("tek büyük değer diğerlerini tek renge indirmez", () => {
    const s = naturalScale([1_000_000, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
    expect(s.classes).toHaveLength(5);
    expect(s.colorOf(2)).toBe(RAMP[0]);
    expect(s.colorOf(1_000_000)).toBe(RAMP[4]);
    expect(s.colorOf(10)).not.toBe(RAMP[4]); // aykırı değer kendi sınıfında
    expect(s.colorOf(5)).not.toBe(s.colorOf(8));
  });
  it("null, 0 ve eşit değerleri ayırır", () => {
    const s = naturalScale([null, 0, 4, 4, 4, 4, 9]);
    expect(s.colorOf(null)).toBeNull();
    expect(s.colorOf(0)).toBe(ZERO_FILL);
    expect(s.classes.reduce((n, c) => n + c.count, 0)).toBe(5);
    expect(s.classes[0]).toMatchObject({ min: 4, max: 4, count: 4 });
    expect(naturalScale([]).classes).toEqual([]);
  });
});

describe("küçültülmüş haritalar", () => {
  const read = (p: string) => JSON.parse(fs.readFileSync(path.join(process.cwd(), p), "utf8")) as { viewBox: string; locations: { code: string; name: string; path: string }[] };
  /** Alt yolların uç noktalarını mutlak koordinata çevirir (M/m, L/l, C/c, Z/z). */
  const points = (d: string) => {
    const tk = d.match(/[a-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi)!;
    const out: [number, number][] = []; let i = 0, c = "", x = 0, y = 0, sx = 0, sy = 0;
    while (i < tk.length) {
      if (/^[a-z]$/i.test(tk[i]!)) c = tk[i++]!;
      if (/z/i.test(c)) { x = sx; y = sy; continue; }
      if (/c/i.test(c)) i += 4;
      const a = Number(tk[i++]), b = Number(tk[i++]), rel = c === c.toLowerCase();
      x = rel ? x + a : a; y = rel ? y + b : b;
      if (/m/i.test(c)) { sx = x; sy = y; c = rel ? "l" : "L"; }
      out.push([x, y]);
    }
    return out;
  };
  const box = (p: [number, number][]) => [Math.min(...p.map((q) => q[0])), Math.max(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[1]))];
  it.each([["turkey", 81, 0.12], ["world", 250, 1.6]] as const)("%s: tüm kodlar durur, sınırlar kaymaz", (name, count, tolerance) => {
    const src = read(`src/lib/geo/${name}.json`), out = read(`public/maps/${name}.json`);
    expect(out.locations).toHaveLength(count);
    expect(out.locations.map((l) => [l.code, l.name])).toEqual(src.locations.map((l) => [l.code, l.name]));
    src.locations.forEach((l, i) => {
      const a = points(l.path), b = points(out.locations[i]!.path).map(([x, y]) => [x / 10, y / 10] as [number, number]);
      expect(b.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
      const A = box(a), B = box(b);
      // Dünya: ana karadan uzak, görünmeyecek kadar küçük adacıklar atıldığı için yalnızca dışarı taşma denetlenir.
      if (name === "turkey") A.forEach((v, k) => expect(Math.abs(v - B[k]!), l.code).toBeLessThan(tolerance));
      else { expect(B[0]!, l.code).toBeGreaterThan(A[0]! - tolerance); expect(B[1]!, l.code).toBeLessThan(A[1]! + tolerance); expect(B[2]!, l.code).toBeGreaterThan(A[2]! - tolerance); expect(B[3]!, l.code).toBeLessThan(A[3]! + tolerance); }
    });
  });
});

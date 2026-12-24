import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseTheme } from "@/lib/theme";

const css = fs.readFileSync(path.join(__dirname, "../src/app/globals.css"), "utf8");
const vars = (block: string) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!]));
const cut = (from: string) => { const i = css.indexOf(from); return css.slice(i, css.indexOf("\n}", i)); };
const night = { ...vars(cut("@theme static {")), ...vars(cut(":root {")) }, day = vars(cut('[data-tema="gunduz"] {'));
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };

describe("tema", () => {
  it("bilinmeyen çerez geceye düşer", () => {
    expect([undefined, "", "x", "gece", "gunduz"].map(parseTheme)).toEqual(["gece", "gece", "gece", "gece", "gunduz"]);
  });
  it("her renk değişkeninin gündüz karşılığı vardır", () => {
    const colours = Object.keys(night).filter((k) => !/^(font|radius|ease|shadow)-/.test(k));
    expect(colours.length).toBeGreaterThan(35);
    expect(Object.keys(day).sort()).toEqual(colours.sort());
  });
  it.each([["gece", night], ["gündüz", day]] as const)("%s: yazı 4,5:1, denetim 3:1", (_, t) => {
    const low: string[] = [];
    const check = (fg: string, bgs: string[], min: number) => bgs.forEach((bg) => { const c = contrast(t[fg]!, t[bg]!); if (c < min) low.push(`${fg}/${bg} ${c.toFixed(2)}`); });
    const page = ["zemin-ust", "color-zemin", "zemin-alt", "color-yuzey", "color-yuzey-2"];
    for (const c of ["murekkep", "soluk", "ana", "ana-koyu", "gok", "iyi", "uyari", "hata"]) check(`color-${c}`, page, 4.5);
    for (const c of ["murekkep", "soluk", "ana-koyu"]) check(`color-${c}`, ["color-cizgi", "color-ana-acik"], 4.5);
    for (const c of ["iyi", "uyari", "hata"]) check(`color-${c}`, [`color-${c}-acik`], 4.5);
    check("color-ana", ["color-ana-acik"], 4.5);
    check("color-ana-ustu", ["color-ana-dolgu", "color-ana-dolgu-2"], 4.5);
    check("color-zemin", ["color-hata"], 4.5);
    check("color-kenar", page, 3);
    for (const p of ["google", "meta", "tiktok", "linkedin", "ai"]) check(`p-${p}`, ["color-yuzey"], 3);
    check("harita-sinir", ["color-yuzey"], 3);
    expect(low).toEqual([]);
  });
});

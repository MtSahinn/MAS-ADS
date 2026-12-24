/**
 * Hollanda haritalarını üretir (yalnızca sınırlar yenileneceği zaman gerekir):
 *   node scripts/build-nl-maps.mjs <ham-klasör> <mapshaper-bin> <google-geotargets.csv>
 * Ham klasör: provincie, gemeente, wijk, buurt, pc4 (GeoJSON, EPSG:28992) ve woon (yer adı, belediye, il).
 * Kaynak: CBS / Kadaster / PDOK, CC BY 4.0. Google konum listesi: Google Ads API geotargets.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [, , raw, mapshaper, csv] = process.argv;
const read = (f) => JSON.parse(fs.readFileSync(path.join(raw, f), "utf8"));
const PROV = { PV20: ["NL-GR", "Groningen"], PV21: ["NL-FR", "Friesland"], PV22: ["NL-DR", "Drenthe"], PV23: ["NL-OV", "Overijssel"], PV24: ["NL-FL", "Flevoland"], PV25: ["NL-GE", "Gelderland"], PV26: ["NL-UT", "Utrecht"], PV27: ["NL-NH", "Noord-Holland"], PV28: ["NL-ZH", "Zuid-Holland"], PV29: ["NL-ZE", "Zeeland"], PV30: ["NL-NB", "Noord-Brabant"], PV31: ["NL-LI", "Limburg"] };

/* Komşu alanlar ortak sınırı paylaşacak şekilde sadeleştirilir; araya boşluk girmez. */
function simplify(file, percent) {
  const out = path.join(raw, `sade-${file}`);
  execFileSync(process.execPath, [mapshaper, path.join(raw, file), "snap", "-simplify", "weighted", percent, "keep-shapes", "-clean", "-o", out, "format=geojson", "precision=1"], { stdio: "ignore" });
  return JSON.parse(fs.readFileSync(out, "utf8")).features;
}
const polys = (g) => (g.type === "MultiPolygon" ? g.coordinates : g.type === "Polygon" ? [g.coordinates] : []);

// 1 birim = 10 m. Bütün katmanlar aynı koordinatları kullanır; yakınlaştırma yalnızca dönüşümle yapılır.
const X0 = 10000, Y1 = 620000;
const px = ([x, y]) => [Math.round((x - X0) / 10), Math.round((Y1 - y) / 10)];
function shape(g) {
  let d = "", x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const poly of polys(g)) for (const ring of poly) {
    let last = null; const pts = [];
    for (const c of ring) { const p = px(c); if (!last || p[0] !== last[0] || p[1] !== last[1]) pts.push(p); last = p; }
    if (pts.length < 4) continue;
    pts.forEach(([x, y], i) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); d += i === 0 ? `M${x} ${y}` : i === pts.length - 1 ? "z" : `${i === 1 ? "l" : " "}${x - pts[i - 1][0]} ${y - pts[i - 1][1]}`; });
  }
  return { path: d, box: [x0, y0, x1 - x0, y1 - y0] };
}

/* Nokta hangi alanın içinde? */
function locator(features, idOf) {
  const list = features.flatMap((f) => polys(f.geometry).map((p) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of p[0]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return { id: idOf(f.properties), p, x0, y0, x1, y1 };
  }));
  const inRing = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
  const inPoly = (p, x, y) => inRing(p[0], x, y) && !p.slice(1).some((h) => inRing(h, x, y));
  return { at: (x, y) => list.find((a) => x >= a.x0 && x <= a.x1 && y >= a.y0 && y <= a.y1 && inPoly(a.p, x, y))?.id ?? null, inPoly };
}

const gmRaw = read("gemeente.json").features, wijk = read("wijk.json").features, buurt = read("buurt.json").features, pc4 = read("pc4.json").features, woon = read("woon.json");
const gmAt = locator(gmRaw, (p) => p.statcode), wkAt = locator(wijk, (p) => `${p.wk}|${p.naam}`), buAt = locator(buurt, (p) => `${p.bu}|${p.naam}`);
const provOfName = new Map(Object.entries(PROV).map(([k, v]) => [v[1], k]));
provOfName.set("Fryslân", "PV21");
const gmProv = new Map(woon.map(([, gm, prov]) => [gm, provOfName.get(prov)]));
const gmName = new Map(gmRaw.map((f) => [f.properties.statcode, f.properties.statnaam]));
const shown = (gm) => (gm === "GM0518" ? "Den Haag" : gmName.get(gm));

/* Her posta kodu, alanının en büyük kısmını kaplayan belediyeye ve mahalleye (wijk) bağlanır. */
const top = (m) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
const pcInfo = new Map();
for (const f of pc4) {
  const gm = new Map(), wk = new Map(), bu = new Map();
  let area = 0;
  for (const p of polys(f.geometry)) {
    const xs = p[0].map((c) => c[0]), ys = p[0].map((c) => c[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const step = Math.max(Math.sqrt(((x1 - x0) * (y1 - y0)) / 150), 20);
    for (let x = x0 + step / 2; x < x1; x += step) for (let y = y0 + step / 2; y < y1; y += step) {
      if (!gmAt.inPoly(p, x, y)) continue;
      const g = gmAt.at(x, y), w = wkAt.at(x, y), b = buAt.at(x, y);
      area += step * step;
      if (g) gm.set(g, (gm.get(g) ?? 0) + step * step);
      if (w) wk.set(w, (wk.get(w) ?? 0) + step * step);
      if (b) bu.set(b, (bu.get(b) ?? 0) + step * step);
    }
  }
  const g = top(gm), nameOf = (id) => (id?.split("|")[1] ?? "").replace(/^(Wijk|Buurt)\s+[\dA-Z]{1,4}\b[\s.:-]*/i, "").trim();
  // Alanın yarısından çoğu tek bir mahalledeyse (buurt) onun adı, değilse bir üst birimin (wijk) adı.
  const b = top(bu), bName = b && bu.get(b) >= area / 2 ? nameOf(b) : "";
  const clean = bName && !/verspreide huizen|buitengebied|bedrijventerrein|industrie/i.test(bName) ? bName : nameOf(top(wk));
  pcInfo.set(f.properties.pc, { gm: g, name: clean || (g ? shown(g) : ""), n: Math.max(0, f.properties.n ?? 0) });
}

const provinces = simplify("provincie.json", "30%").map((f) => ({ code: PROV[f.properties.statcode][0], name: PROV[f.properties.statcode][1], ...shape(f.geometry) }));
const gemeenten = simplify("gemeente.json", "35%").map((f) => ({ code: f.properties.statcode, name: shown(f.properties.statcode), parent: PROV[gmProv.get(f.properties.statcode)][0], ...shape(f.geometry) }));
const viewBox = "0 0 27000 31500";
const out = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v)); console.log(f, Math.round(fs.statSync(f).size / 1024), "KB"); };
out("public/maps/nl.json", { viewBox, provinces, gemeenten });
const byProv = {};
for (const f of simplify("pc4.json", "7%")) {
  const pc = f.properties.pc, info = pcInfo.get(pc);
  if (!info?.gm) { console.log("belediyesiz posta kodu", pc); continue; }
  (byProv[PROV[gmProv.get(info.gm)][0]] ??= []).push({ code: `NL-${pc}`, name: info.name, parent: info.gm, ...shape(f.geometry) });
}
for (const [p, locations] of Object.entries(byProv)) out(`public/maps/nl-pc4/${p}.json`, { viewBox, locations });

/* Google konum numarası → belediye. Eski belediye ve yer adları CBS yer listesiyle bugünkü belediyeye çevrilir. */
const key = (s) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]/g, "");
const EN = { "North Holland": "PV27", "South Holland": "PV28", "North Brabant": "PV30", Friesland: "PV21" };
const provCode = (n) => EN[n] ?? provOfName.get(n) ?? null;
/* Google'ın kullandığı, CBS yer listesinde bulunmayan adlar → bugünkü belediye */
const EXONYM = Object.fromEntries(Object.entries({
  thehague: "'s-Gravenhage", denhaag: "'s-Gravenhage", denbosch: "'s-Hertogenbosch", haren: "Groningen", amsterdamzuidoost: "Amsterdam",
  hookofholland: "Rotterdam", pernis: "Rotterdam", vondelingenplaat: "Rotterdam", noordwijkaanzee: "Noordwijk", katwijkaanzee: "Katwijk",
  zoeterwouderijndijk: "Zoeterwoude", spakenburg: "Bunschoten", son: "Son en Breugel", breugel: "Son en Breugel", driebergen: "Utrechtse Heuvelrug",
  giessendam: "Hardinxveld-Giessendam", berlikum: "Waadhoeke", menaldum: "Waadhoeke", dronrijp: "Waadhoeke", sintannaparochie: "Waadhoeke",
  bleskensgraaf: "Molenlanden", ruinen: "De Wolden", kloetinge: "Goes", biervliet: "Terneuzen",
}).map(([k, n]) => { const gm = [...gmName].find(([, x]) => x.replace(/ \(.*\)$/, "") === n)?.[0]; if (!gm) throw new Error(`Belediye yok: ${n}`); return [k, gm]; }));
const places = new Map();
for (const [name, gm, prov] of woon) for (const k of [`${provOfName.get(prov)}|${key(name)}`]) places.set(k, places.has(k) && places.get(k) !== gm ? null : gm);
const gmByKey = new Map([...gmName].map(([c, n]) => [`${gmProv.get(c)}|${key(n.replace(/\s*\(.*\)$/, ""))}`, c]));
const row = (l) => { const o = []; let c = "", q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === "," && !q) { o.push(c); c = ""; } else c += ch; } o.push(c); return o; };
const google = {}, missing = [];
for (const r of fs.readFileSync(csv, "utf8").split(/\r?\n/).slice(1).filter(Boolean).map(row)) {
  if (r[4] !== "NL" || !/^(City|Municipality|Borough|District|Neighborhood|Region)$/i.test(r[5])) continue;
  const parts = r[2].split(","), prov = provCode(parts.at(-2)), names = parts.slice(0, -2);
  let gm = null;
  for (const n of [...names].reverse()) gm ??= EXONYM[key(n)] ?? gmByKey.get(`${prov}|${key(n)}`) ?? places.get(`${prov}|${key(n)}`) ?? null;
  if (gm) google[r[0]] = gm; else missing.push(`${r[5]}: ${r[2]}`);
}
console.log("Google konumu eşleşen", Object.keys(google).length, "eşleşmeyen", missing.length);
fs.writeFileSync(path.join(raw, "eslesmeyen.txt"), missing.join("\n"));
out("src/lib/geo/nl.json", {
  provinces: provinces.map(({ code, name }) => [code, name]),
  gemeenten: gemeenten.map(({ code, name, parent }) => [code, name, parent]),
  postcodes: Object.fromEntries([...pcInfo].filter(([, i]) => i.gm).sort().map(([pc, i]) => [pc, [i.gm, i.name, i.n]])),
  google,
});

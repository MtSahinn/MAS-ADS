/**
 * Türkiye haritasını üretir (yalnızca sınırlar veya Google listesi yenileneceği zaman gerekir):
 *   node scripts/build-tr-maps.mjs <ilce.geojson> <mapshaper-bin> <google-geotargets.csv> <geçici-klasör>
 * İlçe sınırları: geoBoundaries TUR ADM2 (kaynak OpenStreetMap, ODbL 1.0). İl sınırı ilçeler birleştirilerek çizilir,
 * böylece iki düzey tam çakışır. Kaynakta ilçenin ili yazmaz; il, turkey-map-react çizimiyle örtüşmeden bulunur
 * ve ilçe sayılarıyla doğrulanır. O çizimden haritaya sınır alınmaz.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const [, , src, mapshaper, csv, tmp] = process.argv;
const COUNTS = { // plaka: ilçe sayısı (2024)
  "01": 15, "02": 9, "03": 18, "04": 8, "05": 7, "06": 25, "07": 19, "08": 9, "09": 17, 10: 20, 11: 8, 12: 8, 13: 7, 14: 9, 15: 11, 16: 17, 17: 12, 18: 12, 19: 14, 20: 19,
  21: 17, 22: 9, 23: 11, 24: 9, 25: 20, 26: 14, 27: 9, 28: 16, 29: 6, 30: 5, 31: 15, 32: 13, 33: 13, 34: 39, 35: 30, 36: 8, 37: 20, 38: 16, 39: 8, 40: 7, 41: 12, 42: 31,
  43: 13, 44: 13, 45: 17, 46: 11, 47: 10, 48: 13, 49: 6, 50: 8, 51: 6, 52: 19, 53: 12, 54: 16, 55: 17, 56: 7, 57: 9, 58: 17, 59: 11, 60: 12, 61: 18, 62: 8, 63: 13, 64: 6,
  65: 13, 66: 14, 67: 8, 68: 8, 69: 3, 70: 6, 71: 9, 72: 6, 73: 7, 74: 4, 75: 6, 76: 4, 77: 6, 78: 6, 79: 4, 80: 7, 81: 8,
};
/** Kaynaktaki İngilizce, eksik veya eski yazımlar */
const NAMES = { Imbros: "Gökçeada", "Prince Islands": "Adalar", Ayvacik: "Ayvacık", Ulukisla: "Ulukışla", "Şarkîkaraağaç": "Şarkikaraağaç", "Ilıç": "İliç", "Karakeçeli": "Karakeçili", "Gediz Merkez": "Gediz", "İbradi": "İbradı" };
const polys = (g) => (g.type === "MultiPolygon" ? g.coordinates : g.type === "Polygon" ? [g.coordinates] : []);
const ascii = (s) => s.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i");
const key = (s) => ascii(s).replace(/[^a-z0-9]/g, "");

/* Metre cinsinden Mercator, ölçek 39. enlemde doğru. */
const RAD = Math.PI / 180, R = 6378137 * Math.cos(39 * RAD);
const metre = ([lon, lat]) => [R * (lon - 25.5) * RAD, R * Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2))];
const features = JSON.parse(fs.readFileSync(src, "utf8")).features.map((f, id) => ({ id, name: f.properties.shapeName.trim(), polys: polys(f.geometry).map((p) => p.map((r) => r.map(metre))) }));

/* ---------- İlçe → il ---------- */
const { cities } = createRequire(import.meta.url)("turkey-map-react/lib/data/index.js");
const provinces = cities.map((c) => ({ code: `TR-${String(c.plateNumber).padStart(2, "0")}`, name: c.name, rings: c.path.split(/z/i).map((d) => {
  const out = [];
  for (const [, cmd, body] of d.matchAll(/([MLC])([^MLC]*)/g)) {
    const n = (body.match(/-?\d+\.?\d*(?:e-?\d+)?/gi) ?? []).map(Number), step = cmd === "C" ? 6 : 2;
    for (let i = step - 2; i < n.length; i += step) out.push([n[i], n[i + 1]]);
  }
  return out;
}).filter((r) => r.length > 2) }));
const boxOf = (pts) => { let a = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, y] of pts) a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)]; return a; };
const inRings = (rings, x, y) => { let c = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
for (const p of provinces) p.box = boxOf(p.rings.flat());
for (const f of features) {
  const rings = f.polys.flat(), [x0, y0, x1, y1] = boxOf(rings.flat());
  f.box = [x0, y0, x1, y1]; f.points = [];
  for (let i = 0; i < 18; i++) for (let j = 0; j < 18; j++) { const x = x0 + ((i + 0.5) * (x1 - x0)) / 18, y = y0 + ((j + 0.5) * (y1 - y0)) / 18; if (inRings(rings, x, y)) f.points.push([x, y]); }
}
/* En küçük kareler: v = a·x² + b·xy + c·y² + d·x + e·y + f */
const basis = (x, y) => { const u = x / 1e6, v = (y - 3.7e6) / 1e6; return [u * u, u * v, v * v, u, v, 1]; };
function fit(from, to) {
  const n = 6, A = Array.from({ length: n }, () => Array(n + 1).fill(0));
  from.forEach(([x, y], k) => { const b = basis(x, y); for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) A[i][j] += b[i] * b[j]; A[i][n] += b[i] * to[k]; } });
  for (let i = 0; i < n; i++) { const p = A.slice(i).reduce((m, r, k) => (Math.abs(r[i]) > Math.abs(A[m][i]) ? i + k : m), i); [A[i], A[p]] = [A[p], A[i]]; for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c <= n; c++) A[r][c] -= f * A[i][c]; } }
  const s = A.map((r, i) => r[n] / r[i]);
  return (x, y) => basis(x, y).reduce((t, b, i) => t + b * s[i], 0);
}
const S = boxOf(features.flatMap((f) => [[f.box[0], f.box[1]], [f.box[2], f.box[3]]])), D = boxOf(provinces.flatMap((p) => p.rings.flat()));
let tx = (x) => D[0] + ((x - S[0]) / (S[2] - S[0])) * (D[2] - D[0]), ty = (_x, y) => D[3] - ((y - S[1]) / (S[3] - S[1])) * (D[3] - D[1]);
for (let round = 0; round < 12; round++) {
  for (const f of features) {
    const votes = new Map();
    for (const [x, y] of f.points) { const X = tx(x, y), Y = ty(x, y), p = provinces.find((q) => X >= q.box[0] && X <= q.box[2] && Y >= q.box[1] && Y <= q.box[3] && inRings(q.rings, X, Y)); if (p) votes.set(p, (votes.get(p) ?? 0) + 1); }
    const [first] = [...votes].sort((a, b) => b[1] - a[1]);
    f.prov = first?.[0] ?? provinces.reduce((m, p) => { const d = Math.hypot((p.box[0] + p.box[2]) / 2 - tx(f.box[0], f.box[1]), (p.box[1] + p.box[3]) / 2 - ty(f.box[0], f.box[1])); return d < m[0] ? [d, p] : m; }, [Infinity, null])[1];
  }
  const pairs = provinces.flatMap((p) => { const own = features.filter((f) => f.prov === p); if (!own.length) return []; const b = boxOf(own.flatMap((f) => [[f.box[0], f.box[1]], [f.box[2], f.box[3]]])); return [[[b[0], b[1]], [p.box[0], p.box[3]]], [[b[2], b[3]], [p.box[2], p.box[1]]]]; });
  tx = fit(pairs.map((q) => q[0]), pairs.map((q) => q[1][0])); ty = fit(pairs.map((q) => q[0]), pairs.map((q) => q[1][1]));
}
/* Çizimin sınırda yanıldığı ilçeler: "ad|bulunan il" → doğru il. */
const FIX = {
  "Cumayeri|TR-54": "TR-81", "İyidere|TR-61": "TR-53", "Ağın|TR-44": "TR-23", "Emirgazi|TR-68": "TR-42", "Selçuk|TR-09": "TR-35", "Kınık|TR-45": "TR-35", "Ayvalık|TR-35": "TR-10",
  "Pehlivanköy|TR-22": "TR-39", "Karacasu|TR-20": "TR-09", "Sarıgöl|TR-20": "TR-45", "Çameli|TR-15": "TR-20", "Çardak|TR-15": "TR-20", "Didim|TR-48": "TR-09", "Seydikemer|TR-07": "TR-48", "Çavdır|TR-07": "TR-15",
  "Yakakent|TR-57": "TR-55", "Buharkent|TR-20": "TR-09", "Beydağ|TR-09": "TR-35", "Altınyayla|TR-48": "TR-15",
};
for (const f of features) { const to = FIX[`${f.name}|${f.prov.code}`]; if (to) f.prov = provinces.find((p) => p.code === to); }
const wrong = provinces.map((p) => [p.name, features.filter((f) => f.prov === p).length, COUNTS[p.code.slice(3)]]).filter(([, a, b]) => a !== b);
if (features.length !== 973 || wrong.length) { console.log(wrong); throw new Error("İlçe sayıları tutmuyor"); }

/* ---------- Adlar ve kodlar ---------- */
for (const f of features) {
  const name = NAMES[f.name] ?? f.name;
  f.centre = /(^|[\s(])merkez(i| İlçe)?\)?$|District$/i.test(name) || name === f.prov.name;
  f.name = f.centre ? `${f.prov.name} Merkez` : name;
  f.code = `${f.prov.code}-${f.centre ? "merkez" : ascii(name).replace(/[^a-z0-9]+/g, "-")}`;
}
if (new Set(features.map((f) => f.code)).size !== 973 || features.filter((f) => f.centre).length !== 51) throw new Error("İlçe kodları tutmuyor");

/* ---------- Çizim: 1 birim = 50 m ---------- */
const [ilce, sade, il] = ["ilce.json", "ilce-sade.json", "il-sade.json"].map((f) => path.join(tmp, f));
fs.writeFileSync(ilce, JSON.stringify({ type: "FeatureCollection", features: features.map((f) => ({ type: "Feature", properties: { code: f.code }, geometry: { type: "MultiPolygon", coordinates: f.polys } })) }));
const run = (...args) => execFileSync(process.execPath, [mapshaper, ...args], { stdio: ["ignore", "ignore", "inherit"] });
run(ilce, "snap", "-simplify", "weighted", "interval=360", "keep-shapes", "-clean", "-o", sade, "format=geojson", "precision=1");
run(sade, "-each", "parent = code.slice(0, 5)", "-dissolve", "parent", "-o", il, "format=geojson", "precision=1");
const [X0, Y1] = [S[0] - 10000, S[3] + 10000], px = ([x, y]) => [Math.round((x - X0) / 50), Math.round((Y1 - y) / 50)];
const viewBox = `0 0 ${px([S[2] + 10000, 0])[0]} ${px([0, S[1] - 10000])[1]}`;
function shape(g) {
  let d = "", b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const ring of polys(g).flat()) {
    const pts = [];
    for (const c of ring) { const p = px(c), last = pts.at(-1); if (!last || p[0] !== last[0] || p[1] !== last[1]) pts.push(p); }
    if (pts.length < 4) continue;
    const r = boxOf(pts); b = [Math.min(b[0], r[0]), Math.min(b[1], r[1]), Math.max(b[2], r[2]), Math.max(b[3], r[3])];
    pts.forEach(([x, y], i) => { d += i === 0 ? `M${x} ${y}` : i === pts.length - 1 ? "z" : `${i === 1 ? "l" : " "}${x - pts[i - 1][0]} ${y - pts[i - 1][1]}`; });
  }
  if (!d) throw new Error("Boş çizim");
  return { path: d.replace(/ -/g, "-"), box: [b[0], b[1], b[2] - b[0], b[3] - b[1]] };
}
const read = (f) => new Map(JSON.parse(fs.readFileSync(f, "utf8")).features.map((x) => [x.properties.code ?? x.properties.parent, shape(x.geometry)]));
const ilceShapes = read(sade), ilShapes = read(il);
const byName = (a, b) => a.code.slice(0, 5).localeCompare(b.code.slice(0, 5)) || a.name.localeCompare(b.name, "tr");
provinces.sort(byName); features.sort(byName);
const out = (f, v) => { fs.writeFileSync(f, JSON.stringify(v)); console.log(f, Math.round(fs.statSync(f).size / 1024), "KB"); };
const need = (m, c) => { const s = m.get(c); if (!s) throw new Error(`Çizim yok: ${c}`); return s; };
out("public/maps/tr.json", {
  viewBox, provinces: provinces.map(({ code, name }) => ({ code, name, ...need(ilShapes, code) })),
  districts: features.map(({ code, name, prov }) => ({ code, name, parent: prov.code, ...need(ilceShapes, code) })),
});

/* ---------- Google konum numarası → ilçe ---------- */
/* İlçe olmayan yerleşim ve mahalleler: "il|ad" → ilçe. Yeri kesin bilinmeyenler listeye alınmaz. */
const PLACES = Object.fromEntries(Object.entries({
  "Bakırköy": "Yesilkoy", "Başakşehir": "Ziya Gokalp,Samlar", "Sarıyer": "Maslak", "Bahçelievler": "Yenibosna Merkez", "Eyüpsultan": "Gokturk Merkez", "Büyükçekmece": "Alkent 2000", "Arnavutköy": "Tayakadin",
  "Çankaya": "Mustafa Kemal", "Elmadağ": "Hasanoglan Fatih", "Serik": "Belek", "Aksu": "Kemeragzi", "Kemer": "Goynuk,Tekirova", "Kaş": "Kalkan", "Alanya": "Kargicak,Payallar", "Manavgat": "Side",
  "Bodrum": "Torba,Yalikavak", "Ortaca": "Dalyan", "Datça": "Datca Mahallesi", "Ula": "Gokova", "Marmaris": "Icmeler", "Fethiye": "Oludeniz", "Çeşme": "Alacati", "Menderes": "Gumuldur Fevzi Cakmak",
  "Edremit": "Akcay,Altinoluk", "Ayvacık": "Kucukkuyu", "Kuşadası": "Guzelcamli", "İzmit": "Alikahya Fatih", "Gebze": "Kirazpinar", "Nilüfer": "Gorukle", "Ürgüp": "Ortahisar", "Nevşehir Merkez": "Goreme",
  "Çerkezköy": "Cerkezkoy Osb", "Adıyaman Merkez": "Altinsehir",
}).flatMap(([ilceAdi, list]) => list.split(",").map((n) => [n, ilceAdi])));
const PLACE_PROVINCE = { Aksu: "TR-07", Kemer: "TR-07", Edremit: "TR-10", "Ayvacık": "TR-17" };
const row = (l) => { const o = []; let c = "", q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === "," && !q) { o.push(c); c = ""; } else c += ch; } o.push(c); return o; };
const provBy = new Map(provinces.map((p) => [key(p.name), p.code])), districtBy = new Map(features.map((f) => [`${f.prov.code}|${key(f.name)}`, f.code]));
for (const f of features) if (f.centre) districtBy.set(`${f.prov.code}|${key(f.prov.name)}`, f.code);
const google = {}, missing = [];
for (const r of fs.readFileSync(csv, "utf8").split(/\r?\n/).slice(1).filter(Boolean).map(row)) {
  if (r[4] !== "TR" || !/^(City|Municipality|District|Neighborhood)$/.test(r[5])) continue;
  const parts = r[2].split(","), prov = provBy.get(key(parts.at(-2))), names = parts.slice(0, -2);
  // En dar ad önce: "Nilufer,Nilufer,Osmangazi,Bursa" Nilüfer'dir. "Istanbul,Istanbul" tek bir ilçe değildir.
  let code = null;
  for (const n of names) {
    const place = PLACES[n], home = place && districtBy.get(`${prov}|${key(place)}`);
    code ??= districtBy.get(`${prov}|${key(n)}`) ?? (home && (PLACE_PROVINCE[place] ?? prov) === prov ? home : null);
  }
  if (code) google[r[0]] = code; else missing.push(`${r[5]}: ${r[2]}`);
}
console.log("Google konumu eşleşen", Object.keys(google).length, "eşleşmeyen", missing.length, missing);
out("src/lib/geo/tr.json", { provinces: provinces.map(({ code, name }) => [code, name]), districts: features.map(({ code, name, prov }) => [code, name, prov.code]), google });

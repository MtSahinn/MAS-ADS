// Harita verisini paketlerden sade JSON'a çevirir. Kaynaklar: turkey-map-react (MIT), @svg-maps/world (CC BY 4.0).
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const { cities } = require(path.join(root, "node_modules/turkey-map-react/lib/data/index.js"));
const out = path.join(root, "src/lib/geo");
const tr = cities.map((c) => ({ code: c.isoCode ?? `TR-${String(c.plateNumber).padStart(2, "0")}`, name: c.name, path: c.path }));
let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
for (const c of cities) for (const m of c.path.matchAll(/(-?\d+\.?\d*)[ ,]+(-?\d+\.?\d*)/g)) {
  const x = +m[1], y = +m[2]; if (/[a-z]/.test(c.path.replace(/z/g, ""))) continue;
  x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
}
fs.writeFileSync(path.join(out, "turkey.json"), JSON.stringify({ viewBox: [x0 - 5, y0 - 5, x1 - x0 + 10, y1 - y0 + 10].map((n) => +n.toFixed(1)).join(" "), locations: tr }));
const src = fs.readFileSync(path.join(root, "node_modules/@svg-maps/world/index.js"), "utf8").replace(/^export default/, "module.exports =");
const m = { exports: {} }; new Function("module", src)(m);
const names = new Intl.DisplayNames(["tr"], { type: "region" });
const world = m.exports.locations.filter((l) => /^[a-z]{2}$/.test(l.id)).map((l) => ({ code: l.id.toUpperCase(), name: names.of(l.id.toUpperCase()) ?? l.name, path: l.path }));
fs.writeFileSync(path.join(out, "world.json"), JSON.stringify({ viewBox: m.exports.viewBox, locations: world }));
console.log("TR", tr.length, "relatif yol:", cities.filter((c) => /[a-y]/.test(c.path)).length, "viewBox", x0, y0, x1, y1, "| Dünya", world.length, m.exports.viewBox);

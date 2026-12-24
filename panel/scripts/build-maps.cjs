// Dünya haritasını paketten sade JSON'a çevirir. Kaynak: @svg-maps/world (CC BY 4.0). Türkiye ve Hollanda için: build-tr-maps.mjs, build-nl-maps.mjs.
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(root, "node_modules/@svg-maps/world/index.js"), "utf8").replace(/^export default/, "module.exports =");
const m = { exports: {} }; new Function("module", src)(m);
const names = new Intl.DisplayNames(["tr"], { type: "region" });
const world = m.exports.locations.filter((l) => /^[a-z]{2}$/.test(l.id)).map((l) => ({ code: l.id.toUpperCase(), name: names.of(l.id.toUpperCase()) ?? l.name, path: l.path }));
fs.writeFileSync(path.join(root, "src/lib/geo/world.json"), JSON.stringify({ viewBox: m.exports.viewBox, locations: world }));
console.log("Dünya", world.length, m.exports.viewBox);

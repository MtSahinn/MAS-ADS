import type { RemoteGeo } from "@/lib/contracts";
import netherlands from "@/lib/geo/nl.json";
import turkey from "@/lib/geo/tr.json";

/** Türkçe harf, büyük/küçük harf, aksan ve noktalama farklarını siler: "İSTANBUL" = "istanbul" = "Istanbul". */
function words(s: string): string[] {
  return s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}
const NOISE = new Set(["province", "of", "ili", "il", "vilayeti", "city", "buyuksehir", "belediyesi", "turkey", "turkiye", "turkei", "tr"]);
const key = (s: string) => words(s).filter((w) => !NOISE.has(w)).join("");

const tr = turkey as unknown as { provinces: [code: string, name: string][]; districts: [code: string, name: string, province: string][]; google: Record<string, string> };
const PROVINCES = tr.provinces.map(([code, name]) => ({ code, name }));
const BY_CODE = new Map(PROVINCES.map((p) => [p.code, p]));
const BY_KEY = new Map(PROVINCES.map((p) => [key(p.name), p]));
const ALIASES: Record<string, string> = {
  afyon: "TR-03", icel: "TR-33", urfa: "TR-63", maras: "TR-46", kmaras: "TR-46", antep: "TR-27",
  izmit: "TR-41", adapazari: "TR-54", antakya: "TR-31", dersim: "TR-62", surfa: "TR-63",
};
for (const [alias, code] of Object.entries(ALIASES)) BY_KEY.set(alias, BY_CODE.get(code)!);

const DISTRICT = new Map(tr.districts.map(([code, name, province]) => [code, { code, name, province }]));
export const TR_GEO = { provinces: new Map(tr.provinces), districts: DISTRICT };
const DISTRICT_BY_KEY = new Map([...DISTRICT.values()].flatMap((d) => {
  // Merkez ilçesi olan ilde "Bolu" kenti Bolu Merkez'dir.
  const names = d.code.endsWith("-merkez") ? [d.name, BY_CODE.get(d.province)!.name] : [d.name];
  return names.map((n) => [`${d.province}|${words(n).join("")}`, d] as const);
}));

const nl = netherlands as unknown as {
  provinces: [code: string, name: string][]; gemeenten: [code: string, name: string, province: string][];
  postcodes: Record<string, [gemeente: string, name: string, inhabitants: number]>; google: Record<string, string>;
};
const NL_BY_CODE = new Map(nl.provinces.map(([code, name]) => [code, { code, name }]));
export const NL_PROVINCE = new Map(nl.provinces);
const NL_BY_KEY = new Map(nl.provinces.map(([code, name]) => [key(name), { code, name }]));
for (const [alias, code] of Object.entries({ northholland: "NL-NH", southholland: "NL-ZH", northbrabant: "NL-NB", brabant: "NL-NB", fryslan: "NL-FR" })) NL_BY_KEY.set(alias, NL_BY_CODE.get(code)!);
const GEMEENTE = new Map(nl.gemeenten.map(([code, name, province]) => [code, { code, name, province }]));
export const NL_GEO = { gemeenten: GEMEENTE, postcodes: nl.postcodes };

export type Place = { code: string; name: string };
const UNKNOWN = "Bilinmeyen";
/** Eşleşmeyen: "?:<ad>"; ülkesi biliniyorsa "?TR:<ad>", ili de biliniyorsa "?TR-34:<ad>". */
const unmatched = (raw: string | null | undefined, country = ""): Place => {
  const name = raw?.trim() || UNKNOWN;
  return { code: `?${country}:${name}`, name };
};

/**
 * Ham bölge adını ISO 3166-2 koduna çevirir. Ülke biliniyorsa yalnızca o ülkenin illerine bakılır;
 * bilinmiyorsa (Meta) önce Türkiye, sonra Hollanda. Eşleşmeyen bölge atılmaz: "?:<ham ad>".
 */
export function normalizeRegion(raw: string | null | undefined, countryCode?: string | null): Place {
  if (!raw?.trim()) return unmatched(null);
  const country = countryCode?.toUpperCase(), code = raw.trim().toUpperCase(), k = key(raw);
  const hit = (!country || country === "TR" ? BY_CODE.get(code) ?? BY_KEY.get(k) : undefined)
    ?? (!country || country === "NL" ? NL_BY_CODE.get(code) ?? NL_BY_KEY.get(k) : undefined);
  return hit ? { ...hit } : unmatched(raw);
}

/** Google'ın konum kaydı. canonical: "Rotterdam,South Holland,Netherlands" */
export type GoogleTarget = { id: string; name: string; canonical: string | null; country: string | null };
/** Üst birimiyle birlikte ad: aynı adlı ilçeler (ör. iki "Merkez") birbirine karışmasın. */
const longName = (g: GoogleTarget) => [...new Set((g.canonical ?? g.name).split(",").slice(0, -1).map((s) => s.trim()))].join(", ") || g.name;

/**
 * Google'ın Türkiye konumu → ilçe. Önce numara, listede olmayan yeni kayıtlarda ad: "Beylikduzu,Istanbul,Turkiye".
 * "Istanbul,Istanbul,Turkiye" tek bir ilçe değildir; ili korunur, ilçesi belirsiz kalır: "?TR-34:<ad>".
 */
function turkishCity(g: GoogleTarget): Place {
  const parts = (g.canonical ?? "").split(",").slice(0, -1), province = BY_KEY.get(key(parts.pop() ?? ""));
  const d = DISTRICT.get(tr.google[g.id] ?? "") ?? parts.map((n) => DISTRICT_BY_KEY.get(`${province?.code}|${words(n).join("")}`)).find(Boolean);
  if (d) return { code: d.code, name: d.name };
  return province && key(g.name) === key(province.name) ? unmatched(`${province.name} (ilçesi belirsiz)`, province.code) : unmatched(longName(g), province?.code ?? "TR");
}

/** country: Google yeri bildirmese de satırın ülkesi bilinir. */
export function normalizeCity(g: GoogleTarget | undefined, country?: string | null): Place {
  if (!g) return unmatched(null, country ?? "");
  if (g.country === "TR") return turkishCity(g);
  const gm = g.country === "NL" ? GEMEENTE.get(nl.google[g.id] ?? "") : undefined;
  return gm ? { code: gm.code, name: gm.name } : unmatched(longName(g), g.country ?? "");
}
export function normalizePostal(g: GoogleTarget | undefined, country?: string | null): Place {
  if (!g) return unmatched(null, country ?? "");
  const pc = g.country === "NL" ? /^\d{4}/.exec(g.name)?.[0] : undefined, info = pc ? nl.postcodes[pc] : undefined;
  return pc && info ? { code: `NL-${pc}`, name: `${pc} ${info[1]}` } : unmatched(longName(g), g.country ?? "");
}

const countryNames = new Intl.DisplayNames(["tr"], { type: "region", fallback: "none" });
const COUNTRY_ALIASES: Record<string, string> = { UK: "GB", EL: "GR" };
export function normalizeCountry(raw: string | null | undefined): Place {
  const up = raw?.trim().toUpperCase() ?? "";
  const code = COUNTRY_ALIASES[up] ?? up;
  const name = /^[A-Z]{2}$/.test(code) && code !== "ZZ" ? countryNames.of(code) : undefined;
  return name ? { code, name } : unmatched(raw);
}

/** Aynı (tarih, düzey, kod) satırlarını toplar. null + null = null: "platform vermiyor" bilgisi 0'a dönüşmez. */
export function mergeGeo(rows: RemoteGeo[]): RemoteGeo[] {
  const out = new Map<string, RemoteGeo>();
  for (const r of rows) {
    const k = `${r.date}|${r.level}|${r.code}`;
    const o = out.get(k);
    if (!o) { out.set(k, { ...r }); continue; }
    o.impressions += r.impressions;
    o.clicks += r.clicks;
    o.costMicros += r.costMicros;
    if (r.conversions !== null) o.conversions = (o.conversions ?? 0) + r.conversions;
  }
  return [...out.values()];
}

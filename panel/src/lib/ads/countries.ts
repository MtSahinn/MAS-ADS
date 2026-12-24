import { normalizeCountry, normalizeRegion, type Place } from "./regions";

/** Ülkeyi kod yerine adıyla bildiren platformlar (LinkedIn, ChatGPT Ads) için: "Netherlands" → NL. */
const key = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i").replace(/^the\s+/, "").replace(/[^\p{L}\p{N}]+/gu, "");
const BY_NAME = new Map<string, string>();
for (const locale of ["en", "tr"]) {
  const names = new Intl.DisplayNames([locale], { type: "region", fallback: "none" });
  for (let i = 0; i < 676; i++) {
    const code = String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26));
    // Eski kodlar (UK, BU) bugünkü koda çevrilir; X ile başlayanlar ve ZZ, EU, UN gibi kodlar ülke değildir.
    if (/^X[^K]$/.test(code) || ["ZZ", "EU", "EZ", "UN", "QO"].includes(code) || new Intl.Locale(`und-${code}`).region !== code) continue;
    const name = names.of(code);
    if (name && !BY_NAME.has(key(name))) BY_NAME.set(key(name), code);
  }
}
for (const [name, code] of Object.entries({
  turkey: "TR", holland: "NL", usa: "US", unitedstatesofamerica: "US", czechrepublic: "CZ", hongkong: "HK", hongkongsar: "HK", macao: "MO", macau: "MO",
  ivorycoast: "CI", myanmar: "MM", russianfederation: "RU", republicofkorea: "KR", korea: "KR", vietnam: "VN", palestine: "PS", bosniaandherzegovina: "BA", macedonia: "MK",
})) if (!BY_NAME.has(name)) BY_NAME.set(name, code);

export const countryCode = (name: string | null | undefined): string | null => (name ? BY_NAME.get(key(name)) ?? null : null);

/** Kod ya da ad kabul eder; tanınmayan ad "eşleşmeyen" olarak kalır. */
export const countryOf = (raw: string | null | undefined): Place => normalizeCountry(countryCode(raw) ?? raw);

/** "Rotterdam, South Holland, Netherlands" → Zuid-Holland. İl bulunamazsa tam ad eşleşmeyen olarak kalır. */
export function regionOf(raw: string | null | undefined): Place {
  const parts = (raw ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const country = parts.length > 1 ? countryCode(parts.at(-1)) : null;
  if (!country) return normalizeRegion(raw);
  // Sondan başlanır: ülkeden hemen önceki parça ildir, ondan önceki şehirdir.
  for (const part of parts.slice(0, -1).reverse()) {
    const hit = normalizeRegion(part, country);
    if (!hit.code.startsWith("?")) return hit;
  }
  return normalizeRegion(raw, country);
}

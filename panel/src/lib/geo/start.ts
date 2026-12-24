import type { GeoLevel } from "@/lib/db/schema";

export type LandView = "nl" | "tr";
export type MapView = LandView | "world";

/** Görünümün haritasında yeri olan kodlar, düzeye göre. */
const CODE: Record<MapView, Partial<Record<GeoLevel, RegExp>>> = {
  nl: { region: /^NL-[A-Z]{2}$/, city: /^GM\d{4}$/, postal: /^NL-\d{4}$/ },
  tr: { region: /^TR-\d{2}$/, city: /^TR-\d{2}-/ },
  world: { country: /^[A-Z]{2}$/ },
};
/** Kodun bu haritadaki düzeyi; haritada yeri yoksa null. */
export const levelOf = (view: MapView, code: string): GeoLevel | null =>
  (Object.entries(CODE[view]) as [GeoLevel, RegExp][]).find(([, r]) => r.test(code))?.[0] ?? null;

type Row = { code: string; costMicros: number; impressions: number; clicks: number; parents: string[] };
export type StartReports = Record<GeoLevel, { rows: Row[] }>;
export type Place = { scope: string | null; detail: GeoLevel };

/**
 * Bir ülkenin haritası illerden açılır. Tek istisna: tıklamaların tümü tek bir ildense (hiç tıklama yoksa gösterimlerin
 * tümü) ve o ilin ilçe verisi varsa ilin içinden açılır. Yeri bilinmeyen ("?…") tıklama başka yer sayılır.
 */
export function startIn(reports: StartReports, view: LandView): Place {
  const rows = reports.region.rows.filter((r) => r.code.startsWith("?") || levelOf(view, r.code) === "region");
  const by = rows.some((r) => r.clicks > 0) ? "clicks" : "impressions";
  const [only, ...others] = rows.filter((r) => r[by] > 0);
  const inside = only && others.length === 0 && !only.code.startsWith("?")
    && reports.city.rows.some((r) => levelOf(view, r.code) === "city" && r.parents.includes(only.code));
  return inside ? { scope: only.code, detail: "city" } : { scope: null, detail: "region" };
}

/** En çok harcanan ülkenin haritası; o ülkenin ayrıntılı haritası yoksa dünya. */
export function startPlace(reports: StartReports): Place & { view: MapView } {
  const totals = new Map<string, { cost: number; seen: number }>();
  const add = (code: string, r: Row) => { const t = totals.get(code) ?? { cost: 0, seen: 0 }; totals.set(code, { cost: t.cost + r.costMicros, seen: t.seen + r.impressions }); };
  for (const r of reports.country.rows) add(r.code, r);
  // Ülke satırı gelmediyse illerin toplamına bakılır.
  for (const view of ["nl", "tr"] as const) {
    const code = view.toUpperCase();
    if (!totals.has(code)) for (const r of reports.region.rows) if (levelOf(view, r.code) === "region") add(code, r);
  }
  const top = [...totals].filter(([code]) => !code.startsWith("?")).sort(([, a], [, b]) => b.cost - a.cost || b.seen - a.seen)[0]?.[0] ?? "NL";
  const view = top === "NL" ? "nl" : top === "TR" ? "tr" : null;
  return view ? { view, ...startIn(reports, view) } : { view: "world", scope: null, detail: "region" };
}

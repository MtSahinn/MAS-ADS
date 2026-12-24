import type { RemoteKeyword } from "@/lib/contracts";

/** Aynı kelimenin farklı eşleme türleri ve reklam grupları gün içinde tek satırda toplanır. */
export function mergeKeywords(rows: RemoteKeyword[]): RemoteKeyword[] {
  const out = new Map<string, RemoteKeyword>();
  for (const r of rows) {
    const keyword = r.keyword.trim().toLocaleLowerCase("tr"), k = `${r.date}|${keyword}`, o = out.get(k);
    if (!o) { out.set(k, { ...r, keyword }); continue; }
    o.impressions += r.impressions; o.clicks += r.clicks; o.costMicros += r.costMicros; o.conversions += r.conversions;
  }
  return [...out.values()];
}

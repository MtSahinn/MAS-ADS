import { z } from "zod";
import type { Network } from "@/lib/db/schema";
import type { SearchParams } from "@/lib/reports/range";

export const PERIODS = ["7", "30", "90", "365", "hepsi"] as const;
export const SORTS = ["yeni", "izlenme", "begeni"] as const;
export type Period = (typeof PERIODS)[number];
export type PostSort = (typeof SORTS)[number];
export const PERIOD_LABEL: Record<Period, string> = { "7": "Son 7 gün", "30": "Son 30 gün", "90": "Son 90 gün", "365": "Son 1 yıl", hepsi: "Tüm zamanlar" };
export const SORT_LABEL: Record<PostSort, string> = { yeni: "En yeni", izlenme: "En çok izlenen", begeni: "En çok beğenilen" };

export const PAGE_SIZE = 50;
const MAX_SHOWN = 500;
export type PostFilters = { network: Network | null; period: Period; sort: PostSort; customerId: string | null; limit: number };

/** Geçersiz parametre hata üretmez, varsayılana düşer. customerId yalnızca yönetici sayfasında kullanılır. */
export function parsePostFilters(sp: SearchParams): PostFilters {
  return {
    network: z.enum(["instagram", "facebook"]).safeParse(sp.ag).data ?? null,
    period: z.enum(PERIODS).safeParse(sp.donem).data ?? "hepsi",
    sort: z.enum(SORTS).safeParse(sp.sirala).data ?? "yeni",
    customerId: z.guid().safeParse(sp.musteri).data ?? null,
    limit: z.coerce.number().int().min(PAGE_SIZE).max(MAX_SHOWN).safeParse(sp.adet).data ?? PAGE_SIZE,
  };
}

/** Varsayılan değerler adrese yazılmaz. */
export function postQuery(f: PostFilters): string {
  const q = new URLSearchParams();
  if (f.customerId) q.set("musteri", f.customerId);
  if (f.network) q.set("ag", f.network);
  if (f.period !== "hepsi") q.set("donem", f.period);
  if (f.sort !== "yeni") q.set("sirala", f.sort);
  if (f.limit !== PAGE_SIZE) q.set("adet", String(f.limit));
  return q.size ? `?${q}` : "?";
}
export const nextLimit = (limit: number) => Math.min(limit + PAGE_SIZE, MAX_SHOWN);

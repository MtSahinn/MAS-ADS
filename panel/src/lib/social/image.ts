import "server-only";
import type { FetchLike, HttpDeps } from "@/lib/ads/http";

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_HOPS = 3;
const WIDTH = 240;
const TYPES = /^image\/(jpeg|png|webp|gif|avif)\b/i;

/** Yalnızca Meta'nın resim sunucuları: platformdan gelen bir adres bu sunucuyu iç ağa istek atmaya zorlayamaz. */
export function isAllowedImageUrl(value: string): boolean {
  let u: URL;
  try { u = new URL(value); } catch { return false; }
  return u.protocol === "https:" && u.port === "" && !u.username && !u.password && /\.(fbcdn\.net|cdninstagram\.com)$/.test(u.hostname);
}

async function readCapped(res: Response): Promise<Uint8Array | null> {
  if (Number(res.headers.get("content-length")) > MAX_BYTES || !res.body) return null;
  const parts: Uint8Array[] = [];
  let size = 0;
  for (const reader = res.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(parts);
    // Başlık eksik veya yanlış olabilir; sınır okunan bayta uygulanır.
    if ((size += value.byteLength) > MAX_BYTES) { await reader.cancel(); return null; }
    parts.push(value);
  }
}

/** Listede kullanılan küçük webp. Resim işlenemezse null. */
export async function shrink(bytes: Uint8Array): Promise<Uint8Array | null> {
  try {
    const { default: sharp } = await import("sharp");
    return await sharp(bytes, { limitInputPixels: 50_000_000 }).rotate().resize({ width: WIDTH, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
  } catch { return null; }
}

/** Resmi indirir ve küçültür. Her sorunda null: resim eksikliği senkronu durdurmaz. */
export async function fetchThumbnail(url: string | null, deps: HttpDeps = {}): Promise<Uint8Array | null> {
  const doFetch: FetchLike = deps.fetch ?? ((u, i) => globalThis.fetch(u, i));
  const signal = AbortSignal.timeout(deps.timeoutMs ?? 15_000);
  try {
    for (let hop = 0; url && hop <= MAX_HOPS; hop++) {
      if (!isAllowedImageUrl(url)) return null;
      const res = await doFetch(url, { redirect: "manual", cache: "no-store", signal });
      if (res.status >= 300 && res.status < 400) {
        const next = res.headers.get("location");
        url = next && new URL(next, url).toString();
        continue;
      }
      if (!res.ok || !TYPES.test(res.headers.get("content-type") ?? "")) return null;
      const bytes = await readCapped(res);
      return bytes && await shrink(bytes);
    }
  } catch { /* ağ hatası veya zaman aşımı */ }
  return null;
}

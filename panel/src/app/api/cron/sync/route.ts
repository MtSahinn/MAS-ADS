import { createHash, timingSafeEqual } from "node:crypto";
import { withLock } from "@/lib/ads/lock";
import { syncAll } from "@/lib/ads/service";
import { syncAllSocial } from "@/lib/social/service";

export const dynamic = "force-dynamic";
export const maxDuration = 800;

const digest = (s: string) => createHash("sha256").update(s).digest();

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "CRON_SECRET tanımlı değil." }, { status: 503 });
  // Özetler eşit uzunlukta olduğundan karşılaştırma süresi değer hakkında bilgi vermez.
  if (!timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`))) {
    return Response.json({ error: "Yetkisiz." }, { status: 401 });
  }
  const run = await withLock("cron-sync", 30 * 60_000, async () => {
    const ads = await syncAll();
    // Paylaşımların alınamaması reklam verisinin sonucunu değiştirmez.
    const social = await syncAllSocial().catch((e) => { console.error("[paylasim] toplu senkron hatası", e instanceof Error ? e.name : "bilinmeyen"); return null; });
    return { ...ads, social };
  });
  if (!run.ran) return Response.json({ error: "Senkron zaten çalışıyor." }, { status: 409 });
  return Response.json(run.value);
}

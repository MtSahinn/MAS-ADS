import { getSession } from "@/lib/auth/session";
import { getThumbnail } from "@/lib/social/queries";

export const dynamic = "force-dynamic";

/** Paylaşımın küçük resmi. Oturum yoksa, paylaşım başkasınınsa veya resim yoksa yanıt aynıdır: 404. */
export async function GET(_request: Request, { params }: { params: Promise<{ postId: string }> }) {
  const user = await getSession();
  const image = user && !user.mustChangePassword ? await getThumbnail(user, (await params).postId) : null;
  if (!image) return new Response("Bulunamadı", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/webp", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'",
      // Vary: aynı tarayıcıda oturum değişirse önceki kullanıcının kopyası kullanılmaz.
      "Cache-Control": "private, max-age=3600", Vary: "Cookie",
    },
  });
}

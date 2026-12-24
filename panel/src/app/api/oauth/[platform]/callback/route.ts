import { NextResponse, type NextRequest } from "next/server";
import { AdsApiError } from "@/lib/ads/errors";
import { consumeState, exchangeCode, isOAuthPlatform, purposeOf } from "@/lib/ads/oauth";
import { PLATFORM_LABEL } from "@/lib/ads/platforms";
import { saveCredential } from "@/lib/ads/registry";
import { audit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth/session";
import { APP_URL } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  const user = await requireAdmin();
  const { platform } = await params;
  if (!isOAuthPlatform(platform)) return new Response("Bulunamadı", { status: 404 });
  const q = request.nextUrl.searchParams;
  // Dönüş sayfası iki sabit adresten biridir; istekten gelen adres kullanılmaz.
  const posts = platform === "meta" && purposeOf(q.get("state")) === "paylasim";
  // Adrese yalnızca sabit kodlar yazılır; platformdan gelen metin yansıtılmaz.
  const back = (query: string) => NextResponse.redirect(`${APP_URL()}/admin/${posts ? "paylasimlar" : "baglantilar"}?${query}&platform=${platform}`);
  const fail = async (reason: string, code?: string | null) => {
    await audit({ userId: user.id, action: "connection.create", target: platform, details: { reason, ...(code ? { code } : {}) }, success: false });
    return back(`hata=${reason}`);
  };

  if (!(await consumeState(platform, user.id, q.get("state")))) return fail("durum");
  const code = q.get("auth_code") ?? q.get("code");
  if (q.get("error") || !code) return fail("iptal");

  let id: string;
  try {
    const { credential, expiresAt } = await exchangeCode(platform, code);
    const date = new Date().toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" });
    id = await saveCredential(platform, `${posts ? "Meta paylaşımları" : PLATFORM_LABEL[platform]} · ${date}`, credential, expiresAt);
  } catch (e) {
    return fail("takas", e instanceof AdsApiError ? e.code : null);
  }
  await audit({ userId: user.id, action: "connection.create", target: id, details: { platform, method: "oauth", ...(posts ? { purpose: "posts" } : {}) } });
  return back(`tamam=baglandi&baglanti=${id}`);
}

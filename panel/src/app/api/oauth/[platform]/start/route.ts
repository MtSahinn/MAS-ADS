import { NextResponse } from "next/server";
import { authorizeUrl, createState, isOAuthPlatform } from "@/lib/ads/oauth";
import { missingEnv } from "@/lib/ads/registry";
import { requireAdmin } from "@/lib/auth/session";
import { APP_URL } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ platform: string }> }) {
  const user = await requireAdmin();
  const { platform } = await params;
  if (!isOAuthPlatform(platform)) return new Response("Bulunamadı", { status: 404 });
  // Paylaşım okuma yalnızca Meta'da vardır; başka platformda amaç yok sayılır.
  const purpose = platform === "meta" && new URL(request.url).searchParams.get("amac") === "paylasim" ? "paylasim" : "reklam";
  if (missingEnv(platform).length) return NextResponse.redirect(`${APP_URL()}/admin/${purpose === "paylasim" ? "paylasimlar" : "baglantilar"}?hata=ayar&platform=${platform}`);
  return NextResponse.redirect(authorizeUrl(platform, await createState(platform, user.id, purpose), purpose));
}

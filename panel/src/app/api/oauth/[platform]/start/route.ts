import { NextResponse } from "next/server";
import { authorizeUrl, createState, isPlatform } from "@/lib/ads/oauth";
import { missingEnv } from "@/lib/ads/registry";
import { requireAdmin } from "@/lib/auth/session";
import { APP_URL } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ platform: string }> }) {
  const user = await requireAdmin();
  const { platform } = await params;
  if (!isPlatform(platform)) return new Response("Bulunamadı", { status: 404 });
  if (missingEnv(platform).length) return NextResponse.redirect(`${APP_URL()}/admin/baglantilar?hata=ayar&platform=${platform}`);
  return NextResponse.redirect(authorizeUrl(platform, await createState(platform, user.id)));
}

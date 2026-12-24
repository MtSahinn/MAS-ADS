import "server-only";
import { and, eq, gt, lt } from "drizzle-orm";
import { randomToken, sha256 } from "@/lib/crypto";
import { getDb, t } from "@/lib/db";
import { APP_URL } from "@/lib/env";
import { AdsApiError } from "./errors";
import { GOOGLE_TOKEN_URL, googleError } from "./google";
import { requestJson, withQuery, type HttpDeps } from "./http";
import { META_GRAPH, META_VERSION, metaError } from "./meta";
import { num, obj, str } from "./parse";
import type { Credential } from "./registry";
import { TIKTOK_BASE, tiktokError } from "./tiktok";

const STATE_MINUTES = 10;
/** LinkedIn ve ChatGPT Ads anahtarla bağlanır, OAuth akışları yoktur. */
const OAUTH_PLATFORMS = ["google", "meta", "tiktok"] as const;
export type OAuthPlatform = (typeof OAUTH_PLATFORMS)[number];
export const isOAuthPlatform = (v: string): v is OAuthPlatform => (OAUTH_PLATFORMS as readonly string[]).includes(v);

/** Paylaşım izinleri ayrı istenir: Meta uygulamasında ekli olmayan tek bir izin bile giriş penceresinin tamamını engeller. */
export type OAuthPurpose = "reklam" | "paylasim";
const ADS_SCOPES = ["ads_management", "ads_read", "business_management"];
export const POST_SCOPES = ["pages_show_list", "pages_read_engagement", "pages_read_user_content", "read_insights", "instagram_basic", "instagram_manage_insights"];
const POSTS_PREFIX = "paylasim.";
/** Amaç state'in parçasıdır; saklanan özet tamamını kapsadığından adreste değiştirilen amaç state'i geçersiz kılar. */
export const purposeOf = (state: string | null): OAuthPurpose => (state?.startsWith(POSTS_PREFIX) ? "paylasim" : "reklam");

export const redirectUri = (p: OAuthPlatform) => `${APP_URL()}/api/oauth/${p}/callback`;

/** Ham state yalnızca tarayıcıya gider; veritabanında özeti durur. */
export async function createState(platform: OAuthPlatform, userId: string, purpose: OAuthPurpose = "reklam"): Promise<string> {
  const db = await getDb();
  await db.delete(t.oauthStates).where(lt(t.oauthStates.expiresAt, new Date()));
  const state = (purpose === "paylasim" ? POSTS_PREFIX : "") + randomToken();
  await db.insert(t.oauthStates).values({ stateHash: sha256(state), platform, userId, expiresAt: new Date(Date.now() + STATE_MINUTES * 60_000) });
  return state;
}

/** Tek kullanımlık: silme ve denetim aynı sorguda olduğu için iki istek aynı state'i kullanamaz. */
export async function consumeState(platform: OAuthPlatform, userId: string, state: string | null): Promise<boolean> {
  if (!state) return false;
  const db = await getDb();
  const rows = await db.delete(t.oauthStates).where(and(
    eq(t.oauthStates.stateHash, sha256(state)), eq(t.oauthStates.platform, platform), eq(t.oauthStates.userId, userId), gt(t.oauthStates.expiresAt, new Date()),
  )).returning({ h: t.oauthStates.stateHash });
  return rows.length === 1;
}

export function authorizeUrl(platform: OAuthPlatform, state: string, purpose: OAuthPurpose = "reklam"): string {
  const redirect_uri = redirectUri(platform);
  if (platform === "google") {
    return withQuery("https://accounts.google.com/o/oauth2/v2/auth", {
      client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri, response_type: "code", scope: "https://www.googleapis.com/auth/adwords",
      access_type: "offline", prompt: "consent", state,
    });
  }
  if (platform === "meta") {
    return withQuery(`https://www.facebook.com/${META_VERSION}/dialog/oauth`, {
      client_id: process.env.META_APP_ID, redirect_uri, response_type: "code", scope: [...ADS_SCOPES, ...(purpose === "paylasim" ? POST_SCOPES : [])].join(","), state,
    });
  }
  // Doğrulanamadı (resmî sayfa okunamadı): adres ve parametre adları üçüncü taraf kılavuzlardan. Dönüşte kod "auth_code" adıyla gelir.
  return withQuery("https://business-api.tiktok.com/portal/auth", { app_id: process.env.TIKTOK_APP_ID, redirect_uri, state });
}

export async function exchangeCode(platform: OAuthPlatform, code: string, deps: HttpDeps = {}): Promise<{ credential: Credential; expiresAt: Date | null }> {
  const need = (v: unknown) => {
    const s = str(v);
    if (!s) throw new AdsApiError(platform, "unexpected");
    return s;
  };
  // Kod tek kullanımlık olduğundan istekler yeniden denenmez (mode: "write").
  if (platform === "google") {
    const body = obj(await requestJson({
      platform, url: GOOGLE_TOKEN_URL, method: "POST", mode: "write", toError: googleError,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code, client_id: process.env.GOOGLE_CLIENT_ID ?? "", client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
        redirect_uri: redirectUri(platform), grant_type: "authorization_code",
      }).toString(),
    }, deps));
    return { credential: { refreshToken: need(body.refresh_token) }, expiresAt: null };
  }
  if (platform === "meta") {
    const app = { client_id: process.env.META_APP_ID, client_secret: process.env.META_APP_SECRET };
    const get = async (params: Record<string, string | undefined>) =>
      obj(await requestJson({ platform, url: withQuery(`${META_GRAPH}/oauth/access_token`, params), mode: "write", toError: metaError }, deps));
    const short = need((await get({ ...app, redirect_uri: redirectUri(platform), code })).access_token);
    const long = await get({ ...app, grant_type: "fb_exchange_token", fb_exchange_token: short });
    const seconds = num(platform, long.expires_in);
    return { credential: { accessToken: need(long.access_token), kind: "user" }, expiresAt: seconds ? new Date(Date.now() + seconds * 1000) : null };
  }
  const body = obj(await requestJson({
    platform, url: `${TIKTOK_BASE}/oauth2/access_token/`, method: "POST", mode: "write", toError: tiktokError,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ app_id: process.env.TIKTOK_APP_ID, secret: process.env.TIKTOK_APP_SECRET, auth_code: code }),
  }, deps));
  // Doğrulanamadı: reklamveren token'ının süresi. Yanıtta süre gelmezse süresiz sayılır; iptalde durum "expired" olur.
  const data = obj(body.data);
  const seconds = num(platform, data.expires_in);
  return { credential: { accessToken: need(data.access_token) }, expiresAt: seconds ? new Date(Date.now() + seconds * 1000) : null };
}

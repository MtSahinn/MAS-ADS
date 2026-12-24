import "server-only";
import { eq } from "drizzle-orm";
import type { AdPlatformAdapter } from "@/lib/contracts";
import { decryptJson, encryptJson } from "@/lib/crypto";
import { getDb, t } from "@/lib/db";
import type { Platform } from "@/lib/db/schema";
import { createChatgptAdapter } from "./chatgpt";
import { createDemoAdapter } from "./demo";
import { AdsApiError } from "./errors";
import { createGoogleAdapter } from "./google";
import { createLinkedinAdapter } from "./linkedin";
import { createMetaAdapter } from "./meta";
import { createTiktokAdapter } from "./tiktok";

export type GoogleCredential = { refreshToken: string };
export type MetaCredential = { accessToken: string; kind: "user" | "system" };
export type TiktokCredential = { accessToken: string };
/** LinkedIn erişim token'ı veya ChatGPT Ads API anahtarı. */
export type TokenCredential = { accessToken: string };
export type Credential = GoogleCredential | MetaCredential | TiktokCredential | TokenCredential;

/** Bağlantı için zorunlu ortam değişkenleri. LinkedIn ve ChatGPT Ads token'ı panelden girilir, uygulama ayarı istemez. */
export const REQUIRED_ENV: Record<Platform, string[]> = {
  google: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "ENCRYPTION_KEY"],
  meta: ["META_APP_ID", "META_APP_SECRET", "ENCRYPTION_KEY"],
  tiktok: ["TIKTOK_APP_ID", "TIKTOK_APP_SECRET", "ENCRYPTION_KEY"],
  linkedin: ["ENCRYPTION_KEY"],
  ai: ["ENCRYPTION_KEY"],
};
export const missingEnv = (platform: Platform) => REQUIRED_ENV[platform].filter((k) => !process.env[k]);

export function adapterFor(platform: Platform, credential: Credential): AdPlatformAdapter {
  const env = (name: string) => {
    const v = process.env[name];
    if (!v) throw new AdsApiError(platform, "config", null, null, `bağlantısı için ${name} ayarı eksik.`);
    return v;
  };
  if (platform === "google") {
    return createGoogleAdapter({
      clientId: env("GOOGLE_CLIENT_ID"), clientSecret: env("GOOGLE_CLIENT_SECRET"),
      refreshToken: (credential as GoogleCredential).refreshToken, loginCustomerId: process.env.GOOGLE_LOGIN_CUSTOMER_ID || null,
    });
  }
  if (platform === "meta") return createMetaAdapter({ accessToken: (credential as MetaCredential).accessToken, appSecret: process.env.META_APP_SECRET || null });
  if (platform === "linkedin") return createLinkedinAdapter({ accessToken: (credential as TokenCredential).accessToken });
  if (platform === "ai") return createChatgptAdapter({ apiKey: (credential as TokenCredential).accessToken });
  return createTiktokAdapter({ accessToken: (credential as TiktokCredential).accessToken, appId: env("TIKTOK_APP_ID"), appSecret: env("TIKTOK_APP_SECRET") });
}

export async function adapterForCredential(credentialId: string): Promise<AdPlatformAdapter> {
  const db = await getDb();
  const [row] = await db.select().from(t.platformCredentials).where(eq(t.platformCredentials.id, credentialId));
  if (!row) throw new Error("Bağlantı bulunamadı.");
  let payload: Credential;
  try { payload = decryptJson<Credential>(row.encryptedPayload); } catch {
    throw new AdsApiError(row.platform, "config", null, null, "bağlantı bilgisi çözülemedi. ENCRYPTION_KEY değişmiş olabilir; hesabı yeniden bağlayın.");
  }
  return adapterFor(row.platform, payload);
}

export async function adapterForAccount(a: typeof t.adAccounts.$inferSelect): Promise<AdPlatformAdapter> {
  if (a.source === "demo") return createDemoAdapter(a);
  if (!a.credentialId) throw new AdsApiError(a.platform, "config", null, null, "bağlantısı kaldırılmış. Hesabı yeniden bağlayın.");
  return adapterForCredential(a.credentialId);
}

export async function saveCredential(platform: Platform, label: string, payload: Credential, expiresAt: Date | null) {
  const db = await getDb();
  const [row] = await db.insert(t.platformCredentials).values({ platform, label, encryptedPayload: encryptJson(payload), expiresAt }).returning({ id: t.platformCredentials.id });
  return row!.id;
}

/** Bağlantının son çağrı sonucuna göre durumunu günceller. */
export async function noteCredentialResult(credentialId: string | null, error: unknown) {
  if (!credentialId) return;
  const status = !error ? "ok" : error instanceof AdsApiError && error.kind === "auth" ? "expired" : null;
  if (!status) return;
  const db = await getDb();
  await db.update(t.platformCredentials).set({ status }).where(eq(t.platformCredentials.id, credentialId));
}

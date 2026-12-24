import "server-only";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { AdsApiError, errorText } from "@/lib/ads/errors";
import { noteCredentialResult, type MetaCredential } from "@/lib/ads/registry";
import { isUuid } from "@/lib/auth/session-store";
import type { ActionResult, RemoteSocialAccount } from "@/lib/contracts";
import { decryptJson } from "@/lib/crypto";
import { getDb, t } from "@/lib/db";
import { createDemoSocial } from "./demo";
import { createMetaSocial, type MetaSocialReader, type SocialReader } from "./meta";
import { mapPool } from "./pool";

type Account = typeof t.socialAccounts.$inferSelect;
const NOT_FOUND: ActionResult = { ok: false, error: "Sayfa veya profil bulunamadı." };

export async function readerForCredential(credentialId: string): Promise<MetaSocialReader> {
  const db = await getDb();
  const [row] = isUuid(credentialId) ? await db.select().from(t.platformCredentials).where(and(eq(t.platformCredentials.id, credentialId), eq(t.platformCredentials.platform, "meta"))) : [];
  if (!row) throw new AdsApiError("meta", "config", null, null, "bağlantısı bulunamadı. Hesabı yeniden bağlayın.");
  let payload: MetaCredential;
  try { payload = decryptJson<MetaCredential>(row.encryptedPayload); } catch {
    throw new AdsApiError("meta", "config", null, null, "bağlantı bilgisi çözülemedi. ENCRYPTION_KEY değişmiş olabilir; hesabı yeniden bağlayın.");
  }
  return createMetaSocial({ accessToken: payload.accessToken, appSecret: process.env.META_APP_SECRET || null });
}

async function readerFor(a: Account): Promise<SocialReader> {
  if (a.source === "demo") return createDemoSocial();
  if (!a.credentialId) throw new AdsApiError("meta", "config", null, null, "bağlantısı kaldırılmış. Hesabı yeniden bağlayın.");
  return readerForCredential(a.credentialId);
}

/**
 * Bağlantının eriştiği sayfa ve profiller. setup: önce Meta uygulamasında izin eklenmeli; bu durumda ham hata yerine adımlar gösterilir.
 * missing: verilmediği bilinen izinler (Meta söylemiyorsa boş).
 */
export type RemoteSocialList = { accounts: RemoteSocialAccount[]; missing: string[]; setup: boolean; error: string | null };
export async function listRemoteSocial(credentialId: string): Promise<RemoteSocialList> {
  let missing: string[] = [];
  try {
    const reader = await readerForCredential(credentialId);
    // İzin listesi yalnızca açıklama içindir; alınamazsa listeleme sürer.
    missing = await reader.missingScopes().catch(() => []);
    const accounts = await reader.listAccounts();
    await noteCredentialResult(credentialId, null);
    return { accounts, missing, setup: missing.length > 0, error: null };
  } catch (e) {
    await noteCredentialResult(credentialId, e);
    const setup = e instanceof AdsApiError && (e.kind === "permission" || (e.kind === "invalid" && missing.length > 0));
    return { accounts: [], missing, setup, error: setup ? null : errorText(e) };
  }
}

export async function syncSocialAccount(id: string): Promise<ActionResult> {
  if (!isUuid(id)) return NOT_FOUND;
  const db = await getDb();
  const [account] = await db.select().from(t.socialAccounts).where(eq(t.socialAccounts.id, id));
  if (!account) return NOT_FOUND;
  try {
    const reader = await readerFor(account);
    const { posts, warning } = await reader.fetchPosts(account.network, account.externalId);
    // Aynı kimlik iki kez gelirse tek upsert içinde çakışır.
    const unique = [...new Map(posts.map((p) => [p.externalId, p])).values()];
    const have = new Set(unique.length ? (await db.select({ ext: t.socialPosts.externalId }).from(t.socialPosts).where(and(
      eq(t.socialPosts.socialAccountId, id), isNotNull(t.socialPosts.thumbnail), inArray(t.socialPosts.externalId, unique.map((p) => p.externalId)),
    ))).map((r) => r.ext) : []);
    const now = new Date();
    const rows = await mapPool(unique, 4, async (post) => {
      const { thumbnailUrl: _url, ...p } = post;
      return { ...p, socialAccountId: id, thumbnail: have.has(p.externalId) ? null : await reader.thumbnail(post), updatedAt: now };
    });
    await db.transaction(async (tx) => {
      // Aynı hesabın eşzamanlı iki senkronu sıraya girer.
      const [still] = await tx.select({ id: t.socialAccounts.id }).from(t.socialAccounts).where(eq(t.socialAccounts.id, id)).for("update");
      if (!still) return; // Senkron sürerken kaldırıldı.
      if (rows.length) {
        const old = t.socialPosts;
        await tx.insert(t.socialPosts).values(rows).onConflictDoUpdate({
          target: [old.socialAccountId, old.externalId],
          set: {
            kind: sql`excluded.kind`, caption: sql`excluded.caption`, permalink: sql`excluded.permalink`, publishedAt: sql`excluded.published_at`, updatedAt: sql`excluded.updated_at`,
            thumbnail: sql`coalesce(${old.thumbnail}, excluded.thumbnail)`,
            // Bu kez alınamayan sayı, daha önce bilineni silmez.
            views: sql`coalesce(excluded.views, ${old.views})`, reach: sql`coalesce(excluded.reach, ${old.reach})`, likes: sql`coalesce(excluded.likes, ${old.likes})`,
            comments: sql`coalesce(excluded.comments, ${old.comments})`, shares: sql`coalesce(excluded.shares, ${old.shares})`, saves: sql`coalesce(excluded.saves, ${old.saves})`,
          },
        });
      }
      await tx.update(t.socialAccounts).set({ lastSyncAt: now, lastSyncError: warning }).where(eq(t.socialAccounts.id, id));
    });
    await noteCredentialResult(account.credentialId, null);
    return { ok: true };
  } catch (e) {
    const error = errorText(e);
    if (!(e instanceof AdsApiError)) console.error("[paylasim] senkron hatası", id, e instanceof Error ? e.name : "bilinmeyen");
    await db.update(t.socialAccounts).set({ lastSyncError: error }).where(eq(t.socialAccounts.id, id));
    await noteCredentialResult(account.credentialId, e);
    return { ok: false, error };
  }
}

export async function syncAllSocial(): Promise<{ ok: number; failed: number }> {
  const db = await getDb();
  const queue = await db.select({ id: t.socialAccounts.id }).from(t.socialAccounts)
    .innerJoin(t.customers, eq(t.customers.id, t.socialAccounts.customerId)).where(eq(t.customers.active, true)).orderBy(t.socialAccounts.createdAt);
  const results = await mapPool(queue, 2, (a) => syncSocialAccount(a.id).catch(() => ({ ok: false as const })));
  const ok = results.filter((r) => r.ok).length;
  return { ok, failed: results.length - ok };
}

import "server-only";
import { and, asc, between, eq, sql, type SQL } from "drizzle-orm";
import { PLATFORMS } from "@/lib/ads/platforms";
import { getDb, t } from "@/lib/db";
import type { AccountSource, Network, Platform } from "@/lib/db/schema";
import { presetRange, todayInIstanbul } from "./range";

type Base = {
  id: string; name: string; source: AccountSource; lastSyncAt: Date | null; failed: boolean;
  /** Teknik neden; yalnızca yönetici sorgusunda doludur. */
  reason: string | null;
};
/** spendMicros null: henüz hiç veri çekilmedi. 0: çekildi, harcama yok. */
export type LinkedAdAccount = Base & { platform: Platform; currency: string; spendMicros: number | null };
export type LinkedSocialAccount = Base & { network: Network };
export type LinkedAccounts = { ads: LinkedAdAccount[]; social: LinkedSocialAccount[] };
export type BusinessAccounts = LinkedAccounts & { id: string; name: string; active: boolean };
/** ready: platform bağlantısı var ama hesap atanmamış. */
export type PlatformState = { platform: Platform; accounts: number; ready: boolean };

const { adAccounts: acc, dailyMetrics: dm, socialAccounts: soc, customers } = t;
const UNLINKED = "Platform bağlantısı silinmiş. Hesabı yeniden bağlayın.";

const base = (r: { source: AccountSource; credentialId: string | null; error: string | null }, admin: boolean) => {
  const reason = r.error ?? (r.source === "live" && !r.credentialId ? UNLINKED : null);
  return { failed: !!reason, reason: admin ? reason : null };
};

async function load(admin: boolean, customerId: string | null, today: string) {
  const db = await getDb();
  const range = presetRange("30", today);
  const only = (col: typeof acc.customerId | typeof soc.customerId): SQL | undefined => (customerId === null ? undefined : eq(col, customerId));
  const [ads, social] = await Promise.all([
    db.select({
      id: acc.id, customerId: acc.customerId, name: acc.name, platform: acc.platform, currency: acc.currency, source: acc.source, lastSyncAt: acc.lastSyncAt,
      error: acc.lastSyncError, credentialId: acc.credentialId, spend: sql<number>`coalesce(sum(${dm.costMicros}), 0)::float8`,
    }).from(acc).leftJoin(dm, and(eq(dm.adAccountId, acc.id), between(dm.date, range.from, range.to)))
      .where(only(acc.customerId)).groupBy(acc.id).orderBy(asc(acc.name)),
    db.select({
      id: soc.id, customerId: soc.customerId, name: soc.name, network: soc.network, source: soc.source, lastSyncAt: soc.lastSyncAt, error: soc.lastSyncError, credentialId: soc.credentialId,
    }).from(soc).where(only(soc.customerId)).orderBy(asc(soc.network), asc(soc.name)),
  ]);
  return (id: string): LinkedAccounts => ({
    ads: ads.filter((a) => a.customerId === id).sort((a, b) => PLATFORMS.indexOf(a.platform) - PLATFORMS.indexOf(b.platform))
      .map((a) => ({ id: a.id, name: a.name, platform: a.platform, currency: a.currency, source: a.source, lastSyncAt: a.lastSyncAt, spendMicros: a.lastSyncAt ? a.spend : null, ...base(a, admin) })),
    social: social.filter((s) => s.customerId === id)
      .map((s) => ({ id: s.id, name: s.name, network: s.network, source: s.source, lastSyncAt: s.lastSyncAt, ...base(s, admin) })),
  });
}

/** Müşteri sayfası: yalnızca verilen müşteri, hata nedeni hiç dönmez. */
export async function getOwnAccounts(customerId: string, today = todayInIstanbul()): Promise<LinkedAccounts> {
  return (await load(false, customerId, today))(customerId);
}

/** Yalnızca requireAdmin sonrasında çağrılır: bütün müşteriler ve teknik hata nedenleri. */
export async function getAllAccounts(today = todayInIstanbul()): Promise<BusinessAccounts[]> {
  const db = await getDb();
  const [people, of] = await Promise.all([
    db.select({ id: customers.id, name: customers.name, active: customers.active }).from(customers).orderBy(asc(customers.name)),
    load(true, null, today),
  ]);
  return people.map((c) => ({ ...c, ...of(c.id) }));
}

/** Kayıtlı bağlantısı olan platformlar (yönetici). */
export async function getCredentialPlatforms(): Promise<Platform[]> {
  const db = await getDb();
  return (await db.selectDistinct({ platform: t.platformCredentials.platform }).from(t.platformCredentials)).map((c) => c.platform);
}

export const platformStates = (ads: Pick<LinkedAdAccount, "platform">[], credentials: Platform[] = []): PlatformState[] =>
  PLATFORMS.map((platform) => ({ platform, accounts: ads.filter((a) => a.platform === platform).length, ready: credentials.includes(platform) }));

import "server-only";
import { and, asc, desc, eq, gte, sql, type SQL } from "drizzle-orm";
import { addDays, dateIn } from "@/lib/ads/dates";
import { canAccessCustomer, isUuid } from "@/lib/auth/session-store";
import type { SessionUser } from "@/lib/contracts";
import { getDb, t } from "@/lib/db";
import type { Network, PostKind } from "@/lib/db/schema";
import type { PostFilters } from "./filters";

const { socialAccounts: acc, socialPosts: post } = t;

export const POST_METRICS = ["views", "reach", "likes", "comments", "shares", "saves"] as const;
export type PostMetric = (typeof POST_METRICS)[number];
export type PostRow = Record<PostMetric, number | null> & {
  id: string; network: Network; kind: PostKind; caption: string | null; permalink: string | null; publishedAt: Date; hasThumbnail: boolean;
  accountName: string; customerName: string; demo: boolean;
};

/** customerId null: tüm müşteriler (yalnızca yönetici sayfası). total: süzgece uyan paylaşım sayısı. */
export async function listPosts(customerId: string | null, f: Pick<PostFilters, "network" | "period" | "sort" | "limit">, now = new Date()): Promise<{ rows: PostRow[]; total: number }> {
  const db = await getDb();
  const from = f.period === "hepsi" ? null : new Date(`${addDays(dateIn("Europe/Istanbul", now), 1 - Number(f.period))}T00:00:00+03:00`);
  const where = and(customerId === null ? undefined : eq(acc.customerId, customerId), f.network ? eq(acc.network, f.network) : undefined, from ? gte(post.publishedAt, from) : undefined);
  const by: SQL[] = f.sort === "yeni" ? [] : [sql`${f.sort === "izlenme" ? post.views : post.likes} desc nulls last`];
  const [rows, [n]] = await Promise.all([
    db.select({
      id: post.id, network: acc.network, kind: post.kind, caption: post.caption, permalink: post.permalink, publishedAt: post.publishedAt,
      // Resmin kendisi listeye taşınmaz; /api/gorsel ile ayrı istenir.
      hasThumbnail: sql<boolean>`${post.thumbnail} is not null`, accountName: acc.name, customerName: t.customers.name, demo: sql<boolean>`${acc.source} = 'demo'`,
      views: post.views, reach: post.reach, likes: post.likes, comments: post.comments, shares: post.shares, saves: post.saves,
    }).from(post).innerJoin(acc, eq(acc.id, post.socialAccountId)).innerJoin(t.customers, eq(t.customers.id, acc.customerId))
      .where(where).orderBy(...by, desc(post.publishedAt), asc(post.id)).limit(f.limit),
    db.select({ n: sql<number>`count(*)::int` }).from(post).innerJoin(acc, eq(acc.id, post.socialAccountId)).where(where),
  ]);
  return { rows, total: n!.n };
}

/** known: sayısı bilinen paylaşım adedi. Hiçbiri bilinmiyorsa toplam null'dır, 0 değil. */
export function sumPosts(rows: Pick<PostRow, PostMetric>[]): Record<PostMetric, { sum: number | null; known: number }> {
  return Object.fromEntries(POST_METRICS.map((m) => {
    const values = rows.map((r) => r[m]).filter((v): v is number => v !== null);
    return [m, { sum: values.length ? values.reduce((a, b) => a + b, 0) : null, known: values.length }];
  })) as Record<PostMetric, { sum: number | null; known: number }>;
}

/** Başkasının paylaşımı ile var olmayan paylaşım aynı yanıtı verir: null. */
export async function getThumbnail(user: SessionUser, postId: string): Promise<Uint8Array | null> {
  if (!isUuid(postId)) return null;
  const db = await getDb();
  const [row] = await db.select({ customerId: acc.customerId, thumbnail: post.thumbnail }).from(post).innerJoin(acc, eq(acc.id, post.socialAccountId)).where(eq(post.id, postId));
  return row && canAccessCustomer(user, row.customerId) ? row.thumbnail : null;
}

export async function listSocialAccounts(customerId: string | null) {
  const db = await getDb();
  return db.select({
    id: acc.id, network: acc.network, externalId: acc.externalId, name: acc.name, source: acc.source, lastSyncAt: acc.lastSyncAt, lastSyncError: acc.lastSyncError,
    customerId: acc.customerId, customerName: t.customers.name,
  }).from(acc).innerJoin(t.customers, eq(t.customers.id, acc.customerId))
    .where(customerId === null ? undefined : eq(acc.customerId, customerId)).orderBy(asc(t.customers.name), asc(acc.name), asc(acc.network));
}
export type SocialAccountRow = Awaited<ReturnType<typeof listSocialAccounts>>[number];

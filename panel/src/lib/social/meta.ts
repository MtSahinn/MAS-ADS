import "server-only";
import { createHmac } from "node:crypto";
import { AdsApiError, errorText } from "@/lib/ads/errors";
import { requestJson, withQuery, type HttpDeps } from "@/lib/ads/http";
import { META_GRAPH, metaError, type MetaConfig } from "@/lib/ads/meta";
import { POST_SCOPES } from "@/lib/ads/oauth";
import { arr, numericId, obj, str, type Obj } from "@/lib/ads/parse";
import type { RemotePost, RemoteSocialAccount } from "@/lib/contracts";
import type { Network, PostKind } from "@/lib/db/schema";
import { fetchThumbnail } from "./image";
import { mapPool } from "./pool";

export const POST_LIMIT = 50;
const P = "meta";

/** warning: paylaşımlar geldi ama izlenme ve erişim sayıları alınamadı. */
export type PostBatch = { posts: RemotePost[]; warning: string | null };
export interface SocialReader {
  fetchPosts(network: Network, externalId: string): Promise<PostBatch>;
  /** Küçük resim; alınamıyorsa null. */
  thumbnail(post: RemotePost): Promise<Uint8Array | null>;
}
export interface MetaSocialReader extends SocialReader {
  listAccounts(): Promise<RemoteSocialAccount[]>;
  /** Paylaşımlar için gereken ama verilmemiş izinler. */
  missingScopes(): Promise<string[]>;
}

const IG_FIELDS = "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count";
const IG_METRICS = "views,reach,likes,comments,shares,saved";
const PAGE_FIELDS = "id,message,created_time,status_type,permalink_url,full_picture,shares,reactions.limit(0).summary(total_count),comments.limit(0).summary(total_count)";
// post_impressions* Meta tarafından kaldırıldı; yerine bu ikisi kullanılır.
const PAGE_METRICS = "post_media_view,post_total_media_view_unique";

/** Sayı değilse null: tek bir paylaşımın eksik ölçüsü ne 0 sayılır ne de senkronu durdurur. */
const count = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v !== "" ? Number(v) : NaN;
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
};
/** { data: [{ name, values: [{ value }] }] }. Boş küme "veri yok" demektir. */
export function readInsights(body: unknown): Map<string, number | null> {
  return new Map(arr(obj(body).data).map(obj).map((m) => [str(m.name) ?? "", count(obj(arr(m.values)[0]).value ?? obj(m.total_value).value)]));
}
function postDate(v: unknown): Date {
  const d = new Date((str(v) ?? "").replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  if (Number.isNaN(d.getTime())) throw new AdsApiError(P, "unexpected");
  return d;
}
function postId(v: unknown): string {
  const id = str(v);
  if (!id || !/^\d{1,30}(_\d{1,30})?$/.test(id)) throw new AdsApiError(P, "unexpected");
  return id;
}
/** Bağlantı olarak basılacağı için yalnızca ağın kendi https adresi kabul edilir. */
function permalink(v: unknown): string | null {
  try {
    const u = new URL(str(v) ?? "");
    return u.protocol === "https:" && /(^|\.)(instagram|facebook)\.com$/.test(u.hostname) ? u.toString() : null;
  } catch { return null; }
}
const caption = (v: unknown) => str(v)?.replaceAll("\0", "").trim().slice(0, 1000) || null;

export function parseInstagramPost(r: Obj): RemotePost {
  const i = readInsights(r.insights);
  const video = r.media_type === "VIDEO";
  const kind: PostKind = video ? "video" : r.media_type === "CAROUSEL_ALBUM" ? "carousel" : "image";
  return {
    externalId: postId(r.id), kind, caption: caption(r.caption), permalink: permalink(r.permalink), publishedAt: postDate(r.timestamp),
    // Videoda media_url filmin kendisidir; kapak resmi thumbnail_url alanındadır.
    thumbnailUrl: str(video ? r.thumbnail_url : r.media_url),
    views: i.get("views") ?? null, reach: i.get("reach") ?? null, likes: count(r.like_count) ?? i.get("likes") ?? null,
    comments: count(r.comments_count) ?? i.get("comments") ?? null, shares: i.get("shares") ?? null, saves: i.get("saved") ?? null,
  };
}
export function parsePagePost(r: Obj): RemotePost {
  const i = readInsights(r.insights);
  const total = (v: unknown) => count(obj(obj(v).summary).total_count);
  const picture = str(r.full_picture);
  return {
    externalId: postId(r.id), kind: r.status_type === "added_video" ? "video" : picture ? "image" : "text",
    caption: caption(r.message), permalink: permalink(r.permalink_url), publishedAt: postDate(r.created_time), thumbnailUrl: picture,
    views: i.get("post_media_view") ?? null, reach: i.get("post_total_media_view_unique") ?? null,
    likes: total(r.reactions), comments: total(r.comments), shares: count(obj(r.shares).count),
    saves: null, // Facebook sayfa paylaşımlarında kaydetme sayısı yok.
  };
}

const fatal = (e: unknown) => !(e instanceof AdsApiError) || e.kind === "auth" || e.kind === "rate" || e.kind === "config";

export function createMetaSocial(cfg: MetaConfig, deps: HttpDeps = {}): MetaSocialReader {
  // Her token'ın kendi appsecret_proof değeri vardır; sayfa token'ında kullanıcınınki geçmez.
  const get = async (path: string, params: Record<string, string>, token = cfg.accessToken) => obj(await requestJson({
    platform: P, mode: "read", toError: metaError, headers: { Authorization: `Bearer ${token}` },
    url: withQuery(`${META_GRAPH}/${path}`, { ...params, appsecret_proof: cfg.appSecret ? createHmac("sha256", cfg.appSecret).update(token).digest("hex") : undefined }),
  }, deps));
  const rows = (body: Obj): Obj[] => {
    if (!Array.isArray(body.data)) throw new AdsApiError(P, "unexpected");
    return body.data.map(obj);
  };

  /** Önce sayılar listeyle birlikte istenir; bir paylaşım yüzünden liste reddedilirse sayılar tek tek alınır. */
  async function withInsights(path: string, fields: string, metrics: string, token?: string): Promise<{ rows: Obj[]; warning: string | null }> {
    const list = async (f: string) => rows(await get(path, { fields: f, limit: String(POST_LIMIT) }, token)).slice(0, POST_LIMIT);
    try { return { rows: await list(`${fields},insights.metric(${metrics})`), warning: null }; } catch (e) { if (fatal(e)) throw e; }

    const plain = await list(fields);
    let failed = 0, worked = 0, stop = false;
    let last: AdsApiError | null = null;
    const full = await mapPool(plain, 4, async (r) => {
      if (stop) return r;
      try {
        const insights = await get(`${postId(r.id)}/insights`, { metric: metrics }, token);
        worked++;
        return { ...r, insights };
      } catch (e) {
        if (!(e instanceof AdsApiError) || e.kind === "auth") throw e;
        last = e;
        // Sınır dolduysa veya hiçbiri alınamıyorsa (ör. az beğenili sayfa) kalanlar için istek harcanmaz.
        if (e.kind === "rate" || (++failed >= 8 && !worked)) stop = true;
        return r;
      }
    });
    const reason = last as AdsApiError | null;
    return { rows: full, warning: reason && (reason.kind === "rate" || (reason.kind === "permission" && !worked)) ? `İzlenme ve erişim sayıları alınamadı. ${errorText(reason)}` : null };
  }

  return {
    async listAccounts() {
      const out: RemoteSocialAccount[] = [];
      let after: string | undefined;
      for (let page = 0; page < 50; page++) {
        const body = await get("me/accounts", { fields: "id,name,instagram_business_account{id,username}", limit: "100", ...(after ? { after } : {}) });
        for (const r of rows(body)) {
          const id = numericId(P, str(r.id) ?? ""), name = str(r.name) ?? id;
          out.push({ network: "facebook", externalId: id, name });
          const ig = obj(r.instagram_business_account), igId = str(ig.id);
          if (igId) out.push({ network: "instagram", externalId: numericId(P, igId), name: str(ig.username) ? `@${str(ig.username)}` : name });
        }
        // paging.next adresi token içerebildiği için izlenmez.
        const paging = obj(body.paging), next = str(obj(paging.cursors).after);
        if (!paging.next || !next || next === after) break;
        after = next;
      }
      return out;
    },

    async missingScopes() {
      const granted = new Set(rows(await get("me/permissions", {})).filter((r) => r.status === "granted").map((r) => str(r.permission)));
      return POST_SCOPES.filter((s) => !granted.has(s));
    },

    async fetchPosts(network, externalId) {
      const id = numericId(P, externalId);
      if (network === "instagram") {
        const r = await withInsights(`${id}/media`, IG_FIELDS, IG_METRICS);
        return { posts: r.rows.map(parseInstagramPost), warning: r.warning };
      }
      // Sayfa paylaşımları yalnızca sayfanın kendi token'ıyla okunur; saklanmaz, her senkronda yeniden alınır.
      const token = str((await get(id, { fields: "access_token" })).access_token);
      if (!token) throw new AdsApiError(P, "permission");
      const r = await withInsights(`${id}/published_posts`, PAGE_FIELDS, PAGE_METRICS, token);
      return { posts: r.rows.map(parsePagePost), warning: r.warning };
    },

    thumbnail: (post) => fetchThumbnail(post.thumbnailUrl, deps),
  };
}

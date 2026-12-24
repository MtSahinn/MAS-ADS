import { createHmac } from "node:crypto";
import sharp from "sharp";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createDemoSocial } from "@/lib/social/demo";
import { fetchThumbnail, isAllowedImageUrl } from "@/lib/social/image";
import { createMetaSocial, parseInstagramPost, parsePagePost, readInsights } from "@/lib/social/meta";
import { sumPosts } from "@/lib/social/queries";

type Call = { url: URL; token: string };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const metaFail = (code: number, status = 400) => json({ error: { code, message: "GIZLI ayrıntı" } }, status);
function fake(reply: (c: Call) => Response) {
  const calls: Call[] = [];
  const fetch = async (u: string, init?: RequestInit) => {
    const c = { url: new URL(u), token: String((init?.headers as Record<string, string>).Authorization).replace("Bearer ", "") };
    calls.push(c);
    return reply(c);
  };
  return { calls, reader: createMetaSocial({ accessToken: "KULLANICI", appSecret: "SIR" }, { fetch, sleep: async () => {} }) };
}
const insight = (o: Record<string, unknown>) => ({ data: Object.entries(o).map(([name, value]) => ({ name, values: [{ value }] })) });
const media = (id: number, over: object = {}) => ({ id: String(id), media_type: "IMAGE", media_url: "https://a.cdninstagram.com/x.jpg", permalink: "https://www.instagram.com/p/x/", timestamp: "2026-12-01T10:00:00+0000", like_count: 5, comments_count: 0, ...over });
afterEach(() => vi.restoreAllMocks());

describe("paylaşım okuma", () => {
  test("Instagram: tür, resim alanı ve sayılar", () => {
    const image = parseInstagramPost(media(1, { caption: " Merhaba ", insights: insight({ views: 10, reach: 8, shares: 0, saved: 2 }) }));
    expect(image).toMatchObject({ externalId: "1", kind: "image", caption: "Merhaba", views: 10, reach: 8, likes: 5, comments: 0, shares: 0, saves: 2, thumbnailUrl: "https://a.cdninstagram.com/x.jpg" });
    expect(image.publishedAt.toISOString()).toBe("2026-12-01T10:00:00.000Z");
    expect(parseInstagramPost(media(2, { media_type: "VIDEO", media_url: "https://a.cdninstagram.com/film.mp4", thumbnail_url: "https://a.cdninstagram.com/kapak.jpg" }))).toMatchObject({ kind: "video", thumbnailUrl: "https://a.cdninstagram.com/kapak.jpg" });
    expect(parseInstagramPost(media(3, { media_type: "VIDEO", media_url: "https://a.cdninstagram.com/film.mp4" })).thumbnailUrl).toBeNull();
    expect(parseInstagramPost(media(4, { media_type: "CAROUSEL_ALBUM", media_url: undefined }))).toMatchObject({ kind: "carousel", thumbnailUrl: null });
  });
  test("boş küme, eksik ve bozuk sayı null olur, 0 olmaz", () => {
    expect(parseInstagramPost(media(1, { like_count: undefined, comments_count: undefined, insights: { data: [] } })))
      .toMatchObject({ views: null, reach: null, likes: null, comments: null, shares: null, saves: null });
    expect([...readInsights({ data: [{ name: "a", values: [] }, { name: "b", values: [{ value: {} }] }, { name: "c", values: [{ value: 0 }] }, { name: "d", total_value: { value: 4 } }] })])
      .toEqual([["a", null], ["b", null], ["c", 0], ["d", 4]]);
    expect(readInsights(undefined).size).toBe(0);
  });
  test("beğeni sayısı gizliyse ölçümden alınır", () => {
    expect(parseInstagramPost(media(1, { like_count: undefined, insights: insight({ likes: 7 }) })).likes).toBe(7);
  });
  test("Facebook sayfası: tür, tepkiler ve olmayan kaydetme", () => {
    const base = { id: "10_20", created_time: "2026-12-01T10:00:00+0000", permalink_url: "https://www.facebook.com/10/posts/20" };
    expect(parsePagePost({
      ...base, message: "Yazı", status_type: "added_photos", full_picture: "https://s.fbcdn.net/a.jpg", shares: { count: 3 }, reactions: { summary: { total_count: 9 } }, comments: { summary: { total_count: 0 } },
      insights: insight({ post_media_view: 100, post_total_media_view_unique: 80 }),
    })).toMatchObject({ externalId: "10_20", kind: "image", caption: "Yazı", views: 100, reach: 80, likes: 9, comments: 0, shares: 3, saves: null });
    expect(parsePagePost({ ...base, status_type: "added_video", full_picture: "https://s.fbcdn.net/a.jpg" }).kind).toBe("video");
    expect(parsePagePost(base)).toMatchObject({ kind: "text", thumbnailUrl: null, caption: null, views: null, likes: null, shares: null });
  });
  test("ağın dışına çıkan bağlantı basılmaz", () => {
    for (const permalink of ["javascript:alert(1)", "https://instagram.com.kotu.example/p", "http://www.instagram.com/p", undefined]) expect(parseInstagramPost(media(1, { permalink })).permalink).toBeNull();
  });
});

describe("istekler", () => {
  test("Instagram sayıları tek istekte alınır", async () => {
    const f = fake(() => json({ data: [media(1, { insights: insight({ views: 4 }) })] }));
    expect(await f.reader.fetchPosts("instagram", "77")).toMatchObject({ warning: null, posts: [{ views: 4 }] });
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]!.url.pathname).toBe("/v27.0/77/media");
    expect(f.calls[0]!.url.searchParams.get("fields")).toContain("insights.metric(views,reach,likes,comments,shares,saved)");
    expect(f.calls[0]!.url.searchParams.get("limit")).toBe("50");
  });
  test("toplu istek reddedilirse tek tek alınır; hatalı paylaşım yalnızca kendi sayılarını kaybeder", async () => {
    const f = fake(({ url }) => (url.searchParams.get("fields")?.includes("insights") ? metaFail(100) : url.pathname.endsWith("/media") ? json({ data: [media(1), media(2), media(3)] })
      : url.pathname.includes("/2/") ? metaFail(100) : json(insight({ views: 6 }))));
    const r = await f.reader.fetchPosts("instagram", "77");
    expect(r.posts.map((p) => [p.externalId, p.views, p.likes])).toEqual([["1", 6, 5], ["2", null, 5], ["3", 6, 5]]);
    expect(r.warning).toBeNull();
  });
  test("ölçüm izni yoksa temel sayılar gelir ve neden bildirilir; istekler sınırlıdır", async () => {
    const f = fake(({ url }) => (url.searchParams.get("fields")?.includes("insights") || url.pathname.endsWith("/insights") ? metaFail(10, 403) : json({ data: Array.from({ length: 40 }, (_, i) => media(i + 1)) })));
    const r = await f.reader.fetchPosts("instagram", "77");
    expect(r.posts).toHaveLength(40);
    expect(r.posts.every((p) => p.views === null && p.likes === 5)).toBe(true);
    expect(r.warning).toContain("izni vermiyor. (kod: 10)");
    expect(r.warning).not.toContain("GIZLI");
    expect(f.calls.length).toBeLessThan(16);
  });
  test("süresi dolmuş token boş listeye dönüşmez", async () => {
    await expect(fake(() => metaFail(190, 401)).reader.fetchPosts("instagram", "77")).rejects.toMatchObject({ kind: "auth" });
  });
  test("Facebook: sayfa token'ı kendi imzasıyla kullanılır, sayılar yoksa temel bilgiler kalır", async () => {
    const f = fake(({ url }) => (url.searchParams.get("fields") === "access_token" ? json({ access_token: "SAYFA" })
      : url.searchParams.get("fields")?.includes("insights") || url.pathname.endsWith("/insights") ? metaFail(100)
        : json({ data: [{ id: "10_20", created_time: "2026-12-01T10:00:00+0000", reactions: { summary: { total_count: 2 } } }] })));
    const r = await f.reader.fetchPosts("facebook", "10");
    expect(r).toMatchObject({ warning: null, posts: [{ likes: 2, views: null, reach: null }] });
    expect(f.calls[0]!.token).toBe("KULLANICI");
    for (const c of f.calls) {
      expect(c.url.searchParams.get("appsecret_proof")).toBe(createHmac("sha256", "SIR").update(c.token).digest("hex"));
      expect(c.url.search).not.toContain("post_impressions");
      expect(c.url.search).not.toMatch(/SAYFA|KULLANICI/);
    }
    expect(f.calls.slice(1).every((c) => c.token === "SAYFA")).toBe(true);
  });
  test("hesap listesi: sayfa ve bağlı Instagram profili, sayfalı", async () => {
    const f = fake(({ url }) => (url.searchParams.get("after") ? json({ data: [{ id: "2", name: "İki" }] })
      : json({ data: [{ id: "1", name: "Bir", instagram_business_account: { id: "9", username: "bir" } }], paging: { next: "https://x", cursors: { after: "A" } } })));
    expect(await f.reader.listAccounts()).toEqual([{ network: "facebook", externalId: "1", name: "Bir" }, { network: "instagram", externalId: "9", name: "@bir" }, { network: "facebook", externalId: "2", name: "İki" }]);
  });
  test("eksik izinler: reddedilen izin verilmiş sayılmaz", async () => {
    const f = fake(() => json({ data: ["pages_show_list", "pages_read_engagement", "read_insights", "instagram_basic", "instagram_manage_insights"].map((permission) => ({ permission, status: "granted" })).concat({ permission: "pages_read_user_content", status: "declined" }) }));
    expect(await f.reader.missingScopes()).toEqual(["pages_read_user_content"]);
  });
});

describe("resimler", () => {
  const png = () => sharp({ create: { width: 600, height: 300, channels: 3, background: "red" } }).png().toBuffer();
  const image = (body: Uint8Array, headers: Record<string, string> = {}) => new Response(new Uint8Array(body), { headers: { "content-type": "image/png", ...headers } });
  const U = "https://scontent.xx.fbcdn.net/a.png";

  test("yalnızca Meta resim sunucuları", () => {
    for (const u of [U, "https://scontent-ams2-1.cdninstagram.com/v/a.jpg?x=1"]) expect(isAllowedImageUrl(u), u).toBe(true);
    for (const u of ["http://scontent.fbcdn.net/a", "https://fbcdn.net.kotu.example/a", "https://kotufbcdn.net/a", "https://a.fbcdn.net:8443/a", "https://u:p@a.fbcdn.net/a", "https://127.0.0.1/a", "https://a.fbcdn.net@kotu.example/", "file:///etc/passwd", ""]) expect(isAllowedImageUrl(u), u).toBe(false);
  });
  test("240 piksellik webp'ye küçültür", async () => {
    const out = await fetchThumbnail(U, { fetch: async () => image(await png()) });
    expect(await sharp(out!).metadata()).toMatchObject({ format: "webp", width: 240, height: 120 });
  });
  test("izinli sunucu dışına yönlendirme izlenmez, içeridekine izlenir", async () => {
    const seen: string[] = [];
    const to = (location: string) => ({ fetch: async (u: string) => { seen.push(u); return u === U ? new Response(null, { status: 302, headers: { location } }) : image(await png()); } });
    expect(await fetchThumbnail(U, to("http://169.254.169.254/latest"))).toBeNull();
    expect(seen).toEqual([U]);
    expect(await fetchThumbnail(U, to("https://b.fbcdn.net/b.png"))).not.toBeNull();
    const loop = vi.fn(async () => new Response(null, { status: 302, headers: { location: U } }));
    expect(await fetchThumbnail(U, { fetch: loop })).toBeNull();
    expect(loop.mock.calls.length).toBeLessThan(6);
  });
  test("yanlış tür, büyük dosya, bozuk içerik ve ağ hatası resimsiz sayılır", async () => {
    const big = new Uint8Array(9 * 1024 * 1024);
    for (const reply of [() => image(big), () => image(new Uint8Array(4), { "content-length": "99999999" }), () => new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } }), () => image(new Uint8Array([1, 2, 3])), () => new Response(null, { status: 404 }), () => { throw new Error("ağ"); }]) {
      expect(await fetchThumbnail(U, { fetch: async () => reply() })).toBeNull();
    }
    expect(await fetchThumbnail(null)).toBeNull();
  });
});

test("demo paylaşımlar aynı gün aynı, Facebook'ta kaydetme yok, resimler yerelde üretilir", async () => {
  const at = () => new Date("2026-12-24T12:00:00Z");
  const a = await createDemoSocial(at).fetchPosts("instagram", "demo-x"), b = await createDemoSocial(at).fetchPosts("instagram", "demo-x");
  expect(a).toEqual(b);
  expect(a.posts.length).toBeGreaterThan(20);
  expect(new Set(a.posts.map((p) => p.externalId)).size).toBe(a.posts.length);
  expect(a.posts.every((p) => p.publishedAt <= at() && p.reach! <= p.views!)).toBe(true);
  expect((await createDemoSocial(at).fetchPosts("facebook", "demo-x")).posts.every((p) => p.saves === null)).toBe(true);
  expect(await sharp((await createDemoSocial(at).thumbnail(a.posts[0]!))!).metadata()).toMatchObject({ format: "webp", width: 240 });
});

test("toplam: hiç bilinmeyen ölçü null, kısmen bilinende kaç paylaşımın sayıldığı belli", () => {
  const p = { views: 5, reach: null, likes: 1, comments: 0, shares: null, saves: null };
  const s = sumPosts([p, { ...p, views: null }]);
  expect(s.views).toEqual({ sum: 5, known: 1 });
  expect(s.comments).toEqual({ sum: 0, known: 2 });
  expect(s.saves).toEqual({ sum: null, known: 0 });
});

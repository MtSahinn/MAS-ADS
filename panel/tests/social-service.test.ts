import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { t, type Db } from "@/lib/db";
import { freshDb, makeCustomer } from "./helpers/db";
import { openSession } from "./helpers/session";

const web = vi.hoisted(() => ({ jar: new Map<string, string>(), jobs: [] as Promise<unknown>[] }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (k: string) => (web.jar.has(k) ? { value: web.jar.get(k)! } : undefined), set: () => {} }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); }, notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", async (original) => ({ ...await original<typeof import("next/server")>(), after: (f: () => unknown) => void web.jobs.push(Promise.resolve().then(f)) }));

import * as actions from "@/app/admin/paylasimlar/actions";
import { POST as cron } from "@/app/api/cron/sync/route";
import { GET as image } from "@/app/api/gorsel/[postId]/route";
import { GET as callback } from "@/app/api/oauth/[platform]/callback/route";
import { GET as start } from "@/app/api/oauth/[platform]/start/route";
import { saveCredential } from "@/lib/ads/registry";
import { parsePostFilters, postQuery } from "@/lib/social/filters";
import { listPosts } from "@/lib/social/queries";
import { listRemoteSocial, syncAllSocial, syncSocialAccount } from "@/lib/social/service";

let db: Db;
let http = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
let seq = 0;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };

beforeEach(async () => {
  db = await freshDb();
  web.jar.clear(); web.jobs.length = 0;
  http = vi.fn(async () => { throw new Error("beklenmeyen dış istek"); });
  vi.stubGlobal("fetch", http);
  for (const [k, v] of Object.entries({ ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"), APP_URL: "https://panel.example", META_APP_ID: "111", META_APP_SECRET: "SIR", CRON_SECRET: "c" })) vi.stubEnv(k, v);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

async function signIn(role: "admin" | "client", customerId: string | null = null, over: Partial<typeof t.users.$inferInsert> = {}) {
  const [u] = await db.insert(t.users).values({ loginId: `P-${++seq}`, email: "p@example.com", name: "P", role, customerId, passwordHash: "x", mustChangePassword: false, ...over }).returning();
  web.jar.set("oturum", (await openSession(u!.id)).token);
  return u!;
}
async function account(customerId: string, over: Partial<typeof t.socialAccounts.$inferInsert> = {}) {
  return (await db.insert(t.socialAccounts).values({ customerId, network: "instagram", externalId: `demo-${++seq}`, name: "Hesap", source: "demo", ...over }).returning())[0]!;
}
async function addPost(socialAccountId: string, over: Partial<typeof t.socialPosts.$inferInsert> = {}) {
  return (await db.insert(t.socialPosts).values({ socialAccountId, externalId: String(++seq), kind: "image", publishedAt: new Date("2026-12-20T10:00:00Z"), ...over }).returning())[0]!;
}
const credential = () => saveCredential("meta", "Meta", { accessToken: "GIZLI-TOKEN", kind: "user" }, null);
const posts = async (id: string) => db.select().from(t.socialPosts).where(eq(t.socialPosts.socialAccountId, id));

describe("senkron", () => {
  const PIC = "https://a.cdninstagram.com/x.png";
  async function live() {
    const c = await makeCustomer(db);
    return account(c.id, { source: "live", externalId: "77", credentialId: await credential() });
  }
  test("resim bir kez indirilir; sonradan alınamayan sayı ve listeden düşen paylaşım kalır", async () => {
    const png = new Uint8Array(await sharp({ create: { width: 400, height: 400, channels: 3, background: "blue" } }).png().toBuffer());
    let list: object[] = [1, 2].map((id) => ({ id: String(id), media_type: "IMAGE", media_url: PIC, timestamp: "2026-12-01T10:00:00+0000", like_count: 3, insights: { data: [{ name: "views", values: [{ value: 50 }] }] } }));
    http.mockImplementation(async (u) => (u === PIC ? new Response(png, { headers: { "content-type": "image/png" } }) : json({ data: list })));
    const a = await live();
    expect(await syncSocialAccount(a.id)).toEqual({ ok: true });
    list = [{ id: "1", media_type: "IMAGE", media_url: PIC, timestamp: "2026-12-01T10:00:00+0000", like_count: 9 }];
    expect(await syncSocialAccount(a.id)).toEqual({ ok: true });
    const rows = await posts(a.id);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.externalId === "1")).toMatchObject({ likes: 9, views: 50, saves: null });
    expect(rows.every((r) => r.thumbnail && r.thumbnail.length > 0)).toBe(true);
    expect(http.mock.calls.filter(([u]) => u === PIC)).toHaveLength(2);
  });
  test("resim alınamasa da paylaşım kaydedilir", async () => {
    http.mockImplementation(async (u) => (u === PIC ? new Response(null, { status: 403 }) : json({ data: [{ id: "1", media_type: "IMAGE", media_url: PIC, timestamp: "2026-12-01T10:00:00+0000" }] })));
    const a = await live();
    expect(await syncSocialAccount(a.id)).toEqual({ ok: true });
    expect((await posts(a.id))[0]).toMatchObject({ thumbnail: null, likes: null });
  });
  test("hata hesaba yazılır, token sızmaz, bağlantı süresi dolmuş işaretlenir", async () => {
    http.mockImplementation(async () => json({ error: { code: 190, message: "GIZLI-TOKEN" } }, 401));
    const a = await live();
    const r = await syncSocialAccount(a.id);
    expect(r).toMatchObject({ ok: false });
    expect(JSON.stringify(r)).not.toContain("GIZLI");
    expect((await db.select().from(t.socialAccounts))[0]).toMatchObject({ lastSyncAt: null, lastSyncError: expect.stringContaining("kod: 190") });
    expect((await db.select().from(t.platformCredentials))[0]!.status).toBe("expired");
    expect(await syncSocialAccount("x")).toMatchObject({ ok: false });
  });
  test("toplu senkron ve cron: pasif müşteri atlanır, reklam alanları aynı kalır", async () => {
    const on = await makeCustomer(db), off = await makeCustomer(db, { active: false });
    const a = await account(on.id), b = await account(off.id);
    await account(on.id, { source: "live", externalId: "5" }); // bağlantısı silinmiş
    expect(await syncAllSocial()).toEqual({ ok: 1, failed: 1 });
    expect((await posts(a.id)).length).toBeGreaterThan(20);
    expect(await posts(b.id)).toHaveLength(0);
    const res = await cron(new Request("https://x", { method: "POST", headers: { authorization: "Bearer c" } }));
    expect(await res.json()).toEqual({ ok: 0, failed: 0, social: { ok: 1, failed: 1 } });
    expect(http).not.toHaveBeenCalled();
  });
});

describe("liste ve erişim", () => {
  test("müşteri yalnızca kendininkini görür; süzgeç, sıralama ve null'ların sonda kalması", async () => {
    const mine = await makeCustomer(db), other = await makeCustomer(db);
    const ig = await account(mine.id), fb = await account(mine.id, { network: "facebook" }), foreign = await account(other.id);
    const now = new Date("2026-12-24T12:00:00Z");
    await addPost(ig.id, { externalId: "eski", publishedAt: new Date("2026-01-01T00:00:00Z"), views: 100 });
    await addPost(ig.id, { externalId: "yeni", views: null, likes: 5, thumbnail: new Uint8Array([1]) });
    await addPost(fb.id, { externalId: "fb", publishedAt: new Date("2026-12-19T00:00:00Z"), views: 7 });
    await addPost(foreign.id, { externalId: "yabanci", views: 999 });
    const list = async (sp: Record<string, string>, customerId: string | null = mine.id) => (await listPosts(customerId, parsePostFilters(sp), now)).rows.map((r) => r.views);
    expect(await list({})).toEqual([null, 7, 100]);
    expect(await list({ sirala: "izlenme" })).toEqual([100, 7, null]);
    expect(await list({ donem: "30" })).toEqual([null, 7]);
    expect(await list({ ag: "facebook" })).toEqual([7]);
    expect(await list({ musteri: other.id })).toEqual([null, 7, 100]); // adresteki müşteri sorguyu etkilemez
    expect((await listPosts(null, parsePostFilters({}), now)).total).toBe(4);
    const [first] = (await listPosts(mine.id, parsePostFilters({}), now)).rows;
    expect(first).toMatchObject({ hasThumbnail: true, demo: true });
    expect(first).not.toHaveProperty("thumbnail");
  });
  test("süzgeç: geçersiz değer varsayılana düşer, adres geri okunur", () => {
    expect(parsePostFilters({ ag: "x", donem: "1", sirala: "y", musteri: "' or 1=1", adet: "9999999" })).toEqual({ network: null, period: "hepsi", sort: "yeni", customerId: null, limit: 50 });
    const f = parsePostFilters({ ag: "facebook", donem: "30", sirala: "begeni", adet: "100" });
    expect(parsePostFilters(Object.fromEntries(new URLSearchParams(postQuery(f))))).toEqual(f);
  });
  test("resim adresi: oturumsuz, başkasının, geçici şifreli ve olmayan için aynı 404", async () => {
    const mine = await makeCustomer(db), other = await makeCustomer(db);
    const post = await addPost((await account(mine.id)).id, { thumbnail: new Uint8Array([82, 73, 70, 70]) });
    const bare = await addPost((await account(mine.id)).id);
    const get = (postId: string) => image(new Request("https://x"), { params: Promise.resolve({ postId }) });
    expect((await get(post.id)).status).toBe(404);
    await signIn("client", other.id);
    expect((await get(post.id)).status).toBe(404);
    await signIn("client", mine.id, { mustChangePassword: true });
    expect((await get(post.id)).status).toBe(404);
    await signIn("client", mine.id);
    const ok = await get(post.id);
    expect(ok.status).toBe(200);
    expect(new Uint8Array(await ok.arrayBuffer())).toEqual(new Uint8Array([82, 73, 70, 70]));
    expect(ok.headers.get("cache-control")).toMatch(/^private/);
    expect(ok.headers.get("x-content-type-options")).toBe("nosniff");
    for (const id of [bare.id, crypto.randomUUID(), "../x"]) expect((await get(id)).status).toBe(404);
    await signIn("admin");
    expect((await get(post.id)).status).toBe(200);
  });
});

describe("yönetici işlemleri", () => {
  test("müşteri ve oturumsuz kullanıcı hiçbirini çalıştıramaz", async () => {
    const c = await makeCustomer(db), a = await account(c.id);
    const run = async (expected: string) => {
      for (const [name, f] of Object.entries(actions)) await expect(f(null, form({ id: a.id, customerId: c.id, network: "instagram", externalId: "1", credentialId: a.id })), name).rejects.toThrow(expected);
    };
    await run("REDIRECT /giris");
    await signIn("client", c.id);
    await run("NOT_FOUND");
    expect(await db.select().from(t.socialAccounts)).toHaveLength(1);
  });
  test("demo ekleme, kaldırma", async () => {
    await signIn("admin");
    const c = await makeCustomer(db);
    expect(await actions.addDemoSocial(null, form({ customerId: c.id, network: "facebook" }))).toMatchObject({ ok: true });
    const [a] = await db.select().from(t.socialAccounts);
    expect((await posts(a!.id)).length).toBeGreaterThan(10);
    expect(await actions.unlinkSocial(null, form({ id: a!.id }))).toMatchObject({ ok: true });
    expect(await db.select().from(t.socialPosts)).toHaveLength(0);
  });
  test("yalnızca bağlantının eriştiği hesap eklenir ve başka müşteriden alınmaz", async () => {
    await signIn("admin");
    const c = await makeCustomer(db), other = await makeCustomer(db), credentialId = await credential();
    http.mockImplementation(async (u) => json({ data: u.includes("me/accounts") ? [{ id: "1", name: "Sayfa", instagram_business_account: { id: "9", username: "profil" } }] : [] }));
    const link = (over: Record<string, string>) => actions.linkSocial(null, form({ credentialId, network: "instagram", externalId: "9", customerId: c.id, ...over }));
    expect(await link({ externalId: "8" })).toMatchObject({ ok: false });
    expect(await link({ network: "facebook" })).toMatchObject({ ok: false });
    expect(await link({})).toMatchObject({ ok: true });
    await Promise.all(web.jobs);
    expect(await link({ customerId: other.id })).toMatchObject({ ok: false, message: expect.stringContaining("başka bir müşteriye") });
    expect(await db.select().from(t.socialAccounts)).toMatchObject([{ customerId: c.id, name: "@profil", source: "live" }]);
  });
  test("izin eksikse ham hata yerine kurulum adımları istenir", async () => {
    const id = await credential();
    const reply = (accounts: () => Response) => http.mockImplementation(async (u) => (u.includes("me/permissions") ? json({ data: [{ permission: "ads_read", status: "granted" }] }) : accounts()));
    reply(() => json({ error: { code: 200 } }, 403));
    expect(await listRemoteSocial(id)).toMatchObject({ setup: true, error: null, missing: expect.arrayContaining(["pages_show_list", "instagram_basic"]) });
    reply(() => json({ data: [] })); // izin yokken Meta boş liste de dönebilir
    expect(await listRemoteSocial(id)).toMatchObject({ setup: true, accounts: [], error: null });
    reply(() => json({ error: { code: 190 } }, 401));
    expect(await listRemoteSocial(id)).toMatchObject({ setup: false, error: expect.stringContaining("yeniden bağla") });
  });
});

describe("OAuth amacı", () => {
  const p = (platform: string) => ({ params: Promise.resolve({ platform }) });
  const begin = async (query = "") => new URL((await start(new Request(`https://x/api/oauth/meta/start${query}`), p("meta"))).headers.get("location")!);
  const finish = async (state: string | null) => new URL((await callback(new NextRequest(`https://x/api/oauth/meta/callback?code=abc&state=${state}`), p("meta"))).headers.get("location")!);

  test("reklam bağlantısının izinleri değişmez, paylaşım bağlantısı ek izin ister", async () => {
    await signIn("admin");
    const ads = "ads_management,ads_read,business_management";
    expect((await begin()).searchParams.get("scope")).toBe(ads);
    expect((await begin("?amac=baska")).searchParams.get("scope")).toBe(ads);
    const posts = await begin("?amac=paylasim");
    expect(posts.searchParams.get("scope")).toBe(`${ads},pages_show_list,pages_read_engagement,pages_read_user_content,read_insights,instagram_basic,instagram_manage_insights`);
    expect(posts.searchParams.get("redirect_uri")).toBe("https://panel.example/api/oauth/meta/callback");
  });
  test("dönüş amaca göre iki sabit sayfadan birine gider; amacı değiştirilen state geçersizdir", async () => {
    await signIn("admin");
    http.mockImplementation(async () => json({ access_token: "T" }));
    const done = await finish((await begin("?amac=paylasim")).searchParams.get("state"));
    expect([done.origin, done.pathname, done.searchParams.get("tamam")]).toEqual(["https://panel.example", "/admin/paylasimlar", "baglandi"]);
    expect((await finish((await begin()).searchParams.get("state"))).pathname).toBe("/admin/baglantilar");
    const plain = (await begin()).searchParams.get("state");
    const forged = await finish(`paylasim.${plain}`);
    expect([forged.origin, forged.searchParams.get("hata")]).toEqual(["https://panel.example", "durum"]);
    expect(await db.select().from(t.platformCredentials)).toHaveLength(2);
  });
  test("OAuth'u olmayan platformlar 404 döner", async () => {
    await signIn("admin");
    for (const platform of ["linkedin", "ai", "toString"]) {
      expect((await start(new Request("https://x/"), p(platform))).status).toBe(404);
      expect((await callback(new NextRequest("https://x/?code=a&state=b"), p(platform))).status).toBe(404);
    }
  });
});

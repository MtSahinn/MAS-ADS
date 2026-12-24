import "server-only";
import { and, between, eq, sql } from "drizzle-orm";
import { audit } from "@/lib/audit";
import type { ActionResult, DateRange, RemoteCampaign, RemoteKeyword, SessionUser } from "@/lib/contracts";
import { getDb, t, type Db } from "@/lib/db";
import { LIVE_WRITES_ENABLED } from "@/lib/env";
import { addDays, assertRange, dateIn } from "./dates";
import { AdsApiError, errorText } from "./errors";
import { adapterForAccount, noteCredentialResult } from "./registry";
import { mergeGeo } from "./regions";

type Account = typeof t.adAccounts.$inferSelect;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIRST_DAYS = 120;
const DEFAULT_DAYS = 30;

/* ---------- Senkron ---------- */

/** İlk senkron 120 gün; sonrakiler 30 gün (platformlar dönüşümleri geriye dönük düzeltir). Uzun aradan sonra boşluk da kapatılır. */
function defaultRange(a: Account, backfill: boolean): DateRange {
  const to = dateIn(a.timezone);
  const first = addDays(to, 1 - FIRST_DAYS);
  if (!a.lastSyncAt || backfill) return { from: first, to };
  const usual = addDays(to, 1 - DEFAULT_DAYS);
  const sinceLast = addDays(dateIn(a.timezone, a.lastSyncAt), -3);
  const from = sinceLast < usual ? sinceLast : usual;
  return { from: from < first ? first : from, to };
}

/** İlçe, posta kodu ve anahtar kelime verisi sonradan eklendi: hiç yoksa Google hesabının geçmişi baştan çekilir. */
async function needsBackfill(db: Db, a: Account): Promise<boolean> {
  if (a.platform !== "google" || a.source !== "live" || !a.lastSyncAt) return false;
  const [levels, keyword, search] = await Promise.all([
    db.select({ level: t.geoMetrics.level }).from(t.geoMetrics).where(eq(t.geoMetrics.adAccountId, a.id)).groupBy(t.geoMetrics.level),
    db.select({ k: t.keywordMetrics.keyword }).from(t.keywordMetrics).where(eq(t.keywordMetrics.adAccountId, a.id)).limit(1),
    db.select({ id: t.campaigns.id }).from(t.campaigns).innerJoin(t.dailyMetrics, eq(t.dailyMetrics.campaignId, t.campaigns.id))
      .where(and(eq(t.campaigns.adAccountId, a.id), eq(t.campaigns.objective, "SEARCH"))).limit(1),
  ]);
  return (levels.length > 0 && !levels.some((x) => x.level === "city" || x.level === "postal")) || (search.length > 0 && keyword.length === 0);
}

function* chunks<T>(rows: T[], size = 500) {
  for (let i = 0; i < rows.length; i += size) yield rows.slice(i, i + size);
}

export async function syncAccount(adAccountId: string, range?: DateRange): Promise<ActionResult> {
  if (!UUID.test(adAccountId)) return { ok: false, error: "Reklam hesabı bulunamadı." };
  const db = await getDb();
  const [account] = await db.select().from(t.adAccounts).where(eq(t.adAccounts.id, adAccountId));
  if (!account) return { ok: false, error: "Reklam hesabı bulunamadı." };
  try {
    const r = assertRange(range ?? defaultRange(account, await needsBackfill(db, account)));
    const startedAt = new Date();
    const adapter = await adapterForAccount(account);
    const [campaigns, daily, geo, keywords] = await Promise.all([
      adapter.fetchCampaigns(account.externalId), adapter.fetchDaily(account.externalId, r), adapter.fetchGeo(account.externalId, r),
      adapter.fetchKeywords?.(account.externalId, r) ?? [],
    ]);
    const inRange = (x: { date: string }) => x.date >= r.from && x.date <= r.to;
    await store(db, account, startedAt, r, campaigns, daily.filter(inRange), mergeGeo(geo.filter(inRange)), keywords.filter(inRange));
    await noteCredentialResult(account.credentialId, null);
    return { ok: true };
  } catch (e) {
    const error = e instanceof RangeError ? e.message : errorText(e);
    if (!(e instanceof AdsApiError) && !(e instanceof RangeError)) console.error("[ads] senkron hatası", adAccountId, e instanceof Error ? e.name : "bilinmeyen");
    await db.update(t.adAccounts).set({ lastSyncError: error }).where(eq(t.adAccounts.id, adAccountId));
    await noteCredentialResult(account.credentialId, e);
    return { ok: false, error };
  }
}

async function store(
  db: Db, account: Account, startedAt: Date, r: DateRange,
  campaigns: RemoteCampaign[], daily: Awaited<ReturnType<Awaited<ReturnType<typeof adapterForAccount>>["fetchDaily"]>>, geo: ReturnType<typeof mergeGeo>, keywords: RemoteKeyword[],
) {
  const adAccountId = account.id;
  await db.transaction(async (tx) => {
    // Aynı hesabın eşzamanlı iki senkronu sıraya girer.
    await tx.select({ id: t.adAccounts.id }).from(t.adAccounts).where(eq(t.adAccounts.id, adAccountId)).for("update");
    const existing = new Map((await tx.select().from(t.campaigns).where(eq(t.campaigns.adAccountId, adAccountId))).map((c) => [c.externalId, c]));
    const used = new Set(daily.map((d) => d.campaignExternalId));
    const remote = new Map(campaigns.map((c) => [c.externalId, c]));

    const rows: (typeof t.campaigns.$inferInsert)[] = [];
    for (const c of remote.values()) {
      const old = existing.get(c.externalId);
      // Eski, verisi olmayan silinmiş kampanyalar panele taşınmaz.
      if (c.status === "removed" && !old && !used.has(c.externalId)) continue;
      // Demo hesapta tek gerçek kaynak yerel veritabanıdır. Canlıda ise senkron sürerken panelden yapılan değişiklik ezilmez.
      const keep = old && (account.source === "demo" || old.updatedAt > startedAt);
      rows.push({ ...c, ...(keep ? { status: old.status, dailyBudgetMicros: old.dailyBudgetMicros } : {}), adAccountId, updatedAt: keep ? old.updatedAt : startedAt });
    }
    for (const id of used) {
      // Metriği olan ama listede gelmeyen kampanya: harcaması toplamdan düşmesin.
      if (!remote.has(id) && !existing.has(id)) rows.push({ externalId: id, name: `Silinmiş kampanya (${id})`, status: "removed", adAccountId, updatedAt: startedAt });
    }
    for (const part of chunks(rows)) {
      await tx.insert(t.campaigns).values(part).onConflictDoUpdate({
        target: [t.campaigns.adAccountId, t.campaigns.externalId],
        set: {
          name: sql`excluded.name`, status: sql`excluded.status`, objective: sql`excluded.objective`, dailyBudgetMicros: sql`excluded.daily_budget_micros`,
          budgetExternalId: sql`excluded.budget_external_id`, budgetShared: sql`excluded.budget_shared`, updatedAt: sql`excluded.updated_at`,
        },
      });
    }
    for (const old of existing.values()) {
      if (!remote.has(old.externalId) && old.status !== "removed") await tx.update(t.campaigns).set({ status: "removed", updatedAt: startedAt }).where(eq(t.campaigns.id, old.id));
    }

    const ids = new Map((await tx.select({ id: t.campaigns.id, ext: t.campaigns.externalId }).from(t.campaigns).where(eq(t.campaigns.adAccountId, adAccountId))).map((c) => [c.ext, c.id]));
    await tx.delete(t.dailyMetrics).where(and(eq(t.dailyMetrics.adAccountId, adAccountId), between(t.dailyMetrics.date, r.from, r.to)));
    await tx.delete(t.geoMetrics).where(and(eq(t.geoMetrics.adAccountId, adAccountId), between(t.geoMetrics.date, r.from, r.to)));
    await tx.delete(t.keywordMetrics).where(and(eq(t.keywordMetrics.adAccountId, adAccountId), between(t.keywordMetrics.date, r.from, r.to)));
    for (const part of chunks(keywords)) await tx.insert(t.keywordMetrics).values(part.map((k) => ({ ...k, adAccountId })));
    for (const part of chunks(daily)) {
      await tx.insert(t.dailyMetrics).values(part.map(({ campaignExternalId, ...m }) => ({ ...m, campaignId: ids.get(campaignExternalId)!, adAccountId })));
    }
    for (const part of chunks(geo)) await tx.insert(t.geoMetrics).values(part.map((g) => ({ ...g, adAccountId })));
    await tx.update(t.adAccounts).set({ lastSyncAt: new Date(), lastSyncError: null }).where(eq(t.adAccounts.id, adAccountId));
  });
}

export async function syncAll(): Promise<{ ok: number; failed: number }> {
  const db = await getDb();
  const queue = await db.select({ id: t.adAccounts.id }).from(t.adAccounts)
    .innerJoin(t.customers, eq(t.customers.id, t.adAccounts.customerId)).where(eq(t.customers.active, true)).orderBy(t.adAccounts.createdAt);
  const result = { ok: 0, failed: 0 };
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const r = await syncAccount(next.id).catch(() => ({ ok: false as const }));
      if (r.ok) result.ok++; else result.failed++;
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return result;
}

/* ---------- Kampanya değişiklikleri ---------- */

const NOT_FOUND = "Kampanya bulunamadı.";
type Change = { action: string; details: Record<string, unknown>; };
type Target = { campaign: typeof t.campaigns.$inferSelect; account: Account; customer: typeof t.customers.$inferSelect };

/** Oturumdaki kopyaya güvenmez: kullanıcı, müşteri ve kampanya veritabanından yeniden okunur. */
async function authorize(db: Db, user: SessionUser, campaignId: string) {
  const [actor] = UUID.test(user.id) ? await db.select().from(t.users).where(eq(t.users.id, user.id)) : [];
  if (!actor?.active || (actor.role !== "admin" && actor.role !== "client")) return { error: "Bu işlem için yetkiniz yok.", actorId: actor?.id ?? null };
  const [target] = UUID.test(campaignId)
    ? await db.select({ campaign: t.campaigns, account: t.adAccounts, customer: t.customers }).from(t.campaigns)
      .innerJoin(t.adAccounts, eq(t.adAccounts.id, t.campaigns.adAccountId))
      .innerJoin(t.customers, eq(t.customers.id, t.adAccounts.customerId)).where(eq(t.campaigns.id, campaignId))
    : [];
  // Başkasının kampanyası ile var olmayan kampanya aynı yanıtı verir.
  if (!target || (actor.role === "client" && (!actor.customerId || target.customer.id !== actor.customerId))) {
    return { error: NOT_FOUND, actorId: actor.id, ownCustomerId: actor.customerId };
  }
  const deny = (error: string) => ({ error, actorId: actor.id, target });
  if (actor.role === "client") {
    if (!target.customer.active) return deny("Hesabınız etkin değil.");
    if (!target.customer.canManage) return deny("Kampanya yönetme yetkiniz yok. Yöneticinizden isteyebilirsiniz.");
  }
  if (target.campaign.status === "removed") return deny("Silinmiş kampanya değiştirilemez.");
  if (target.account.source === "live" && !LIVE_WRITES_ENABLED()) {
    return deny("Canlı değişiklik kilidi açık: gerçek reklam hesaplarına şu anda değişiklik gönderilmiyor.");
  }
  return { actorId: actor.id, target, role: actor.role };
}

async function record(entry: Parameters<typeof audit>[0]) {
  // Kayıt yazılamadı diye platformda uygulanmış bir değişiklik kullanıcıya "başarısız" gösterilmez.
  try { await audit(entry); } catch { console.error("[ads] denetim kaydı yazılamadı", entry.action, entry.target); }
}

async function change(
  user: SessionUser, campaignId: string, c: Change,
  check: (x: Target, role: "admin" | "client") => { error: string } | { old: unknown },
  apply: (x: Target) => Promise<Partial<typeof t.campaigns.$inferInsert>>,
): Promise<ActionResult> {
  const db = await getDb();
  const auth = await authorize(db, user, campaignId);
  const target = auth.target;
  const refuse = async (error: string, old?: unknown, shown = error): Promise<ActionResult> => {
    await record({
      userId: auth.actorId, customerId: target?.customer.id ?? ("ownCustomerId" in auth ? auth.ownCustomerId : null) ?? null, action: c.action,
      target: target ? target.campaign.id : String(campaignId).slice(0, 64), success: false,
      details: { ...c.details, ...(target ? { campaign: target.campaign.name, platform: target.account.platform, currency: target.account.currency, source: target.account.source } : {}), ...(old !== undefined ? { old } : {}), error },
    });
    return { ok: false, error: shown };
  };
  if (auth.error !== undefined) return refuse(auth.error);
  const verdict = check(auth.target, auth.role);
  if ("error" in verdict) return refuse(verdict.error);

  try {
    const patch = await apply(auth.target);
    try {
      await db.update(t.campaigns).set({ ...patch, updatedAt: new Date() }).where(eq(t.campaigns.id, auth.target.campaign.id));
    } catch {
      return refuse("Değişiklik platformda uygulandı ancak panele kaydedilemedi. Hesabı senkronlayın.", verdict.old);
    }
  } catch (e) {
    await noteCredentialResult(auth.target.account.credentialId, e).catch(() => {});
    return refuse(errorText(e), verdict.old, errorText(e, auth.role === "client"));
  }
  await record({
    userId: auth.actorId, customerId: auth.target.customer.id, action: c.action, target: auth.target.campaign.id, success: true,
    details: { ...c.details, old: verdict.old, campaign: auth.target.campaign.name, platform: auth.target.account.platform, currency: auth.target.account.currency, source: auth.target.account.source },
  });
  return { ok: true };
}

export async function changeCampaignStatus(user: SessionUser, campaignId: string, status: "active" | "paused"): Promise<ActionResult> {
  if (status !== "active" && status !== "paused") return { ok: false, error: "Geçersiz kampanya durumu." };
  return change(user, campaignId, { action: status === "paused" ? "campaign.pause" : "campaign.activate", details: { new: status } },
    ({ campaign, customer, account }, role) => {
      // Tavanın üstünde bütçesi olan duraklatılmış kampanyayı başlatmak da tavanı aşmaktır.
      const cap = customer.maxDailyBudgetMicros;
      if (role === "client" && status === "active" && cap !== null && account.currency === customer.maxDailyBudgetCurrency && (campaign.dailyBudgetMicros ?? 0) > cap) {
        return { error: `Bu kampanyanın günlük bütçesi üst sınırınızın (${(cap / 1e6).toLocaleString("tr-TR")} ${account.currency}) üzerinde. Önce bütçeyi düşürün veya yöneticinize yazın.` };
      }
      return { old: campaign.status };
    },
    async ({ campaign, account }) => {
      await (await adapterForAccount(account)).setCampaignStatus(account.externalId, campaign.externalId, status);
      return { status };
    });
}

export async function changeCampaignBudget(user: SessionUser, campaignId: string, dailyBudgetMicros: number): Promise<ActionResult> {
  return change(user, campaignId, { action: "campaign.budget", details: { new: Number.isFinite(dailyBudgetMicros) ? dailyBudgetMicros : null } },
    ({ campaign, customer, account }, role) => {
      if (!Number.isSafeInteger(dailyBudgetMicros) || dailyBudgetMicros <= 0) return { error: "Günlük bütçe sıfırdan büyük bir tutar olmalıdır." };
      if (campaign.budgetShared) return { error: "Bu kampanya ortak bütçe kullanıyor; bütçesi panelden değiştirilemez." };
      if (campaign.dailyBudgetMicros === null) return { error: "Bu kampanyanın kampanya düzeyinde günlük bütçesi yok; panelden değiştirilemez." };
      if (role === "client") {
        if (customer.maxDailyBudgetMicros === null) return { error: "Bütçe değiştirme yetkiniz yok. Yöneticinizden isteyebilirsiniz." };
        if (account.currency !== customer.maxDailyBudgetCurrency) return { error: `Bütçe yetkiniz yalnızca ${customer.maxDailyBudgetCurrency} hesapları için geçerli. Bu hesap ${account.currency} kullanıyor.` };
        if (dailyBudgetMicros > customer.maxDailyBudgetMicros) {
          return { error: `Günlük bütçe en fazla ${(customer.maxDailyBudgetMicros / 1_000_000).toLocaleString("tr-TR")} ${account.currency} olabilir.` };
        }
      }
      return { old: campaign.dailyBudgetMicros };
    },
    async ({ campaign, account }) => {
      await (await adapterForAccount(account)).setDailyBudget(account.externalId, campaign, dailyBudgetMicros);
      return { dailyBudgetMicros };
    });
}

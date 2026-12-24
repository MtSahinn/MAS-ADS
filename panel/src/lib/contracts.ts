/**
 * Modüller arası sözleşme. Agentlar birbirinin dosyasını beklemeden bu tiplere göre çalışır.
 * Değişiklik yalnızca koordinatör tarafından yapılır.
 */
import type { CampaignStatus, GeoLevel, Network, Platform, PostKind, Role } from "@/lib/db/schema";

/* ---------- Kimlik (src/lib/auth/session.ts) ---------- */
export type SessionUser = {
  id: string; loginId: string; name: string; email: string; role: Role;
  customerId: string | null; mustChangePassword: boolean;
};
export interface AuthApi {
  /** Geçerli oturum yoksa null. İstek başına önbelleklenir (React cache). */
  getSession(): Promise<SessionUser | null>;
  /** Oturum yoksa /giris'e, şifre değişimi zorunluysa /sifre-degistir'e yönlendirir. */
  requireUser(): Promise<SessionUser>;
  /** Admin değilse notFound(). */
  requireAdmin(): Promise<SessionUser>;
  /** Admin herkese; müşteri yalnızca kendi customerId'sine erişir. Aksi halde notFound(). */
  requireCustomerAccess(customerId: string): Promise<SessionUser>;
}

/* ---------- Reklam platformları (src/lib/ads) ---------- */
export type RemoteAccount = { externalId: string; name: string; currency: string; timezone: string };
export type RemoteCampaign = {
  externalId: string; name: string; status: CampaignStatus; objective: string | null;
  dailyBudgetMicros: number | null; budgetExternalId: string | null; budgetShared: boolean;
};
export type RemoteDaily = {
  campaignExternalId: string; date: string; impressions: number; clicks: number;
  costMicros: number; conversions: number; conversionValue: number;
};
export type RemoteGeo = {
  date: string; level: GeoLevel; code: string; name: string; impressions: number; clicks: number;
  costMicros: number; conversions: number | null;
};
export type RemoteKeyword = { date: string; keyword: string; impressions: number; clicks: number; costMicros: number; conversions: number };
export type DateRange = { from: string; to: string }; // YYYY-MM-DD, iki uç dahil

export interface AdPlatformAdapter {
  platform: Platform;
  listAccounts(): Promise<RemoteAccount[]>;
  fetchCampaigns(accountExternalId: string): Promise<RemoteCampaign[]>;
  fetchDaily(accountExternalId: string, range: DateRange): Promise<RemoteDaily[]>;
  fetchGeo(accountExternalId: string, range: DateRange): Promise<RemoteGeo[]>;
  /** Anahtar kelimesi olmayan platformlarda yoktur. */
  fetchKeywords?(accountExternalId: string, range: DateRange): Promise<RemoteKeyword[]>;
  setCampaignStatus(accountExternalId: string, campaignExternalId: string, status: "active" | "paused"): Promise<void>;
  setDailyBudget(accountExternalId: string, campaign: RemoteCampaign, dailyBudgetMicros: number): Promise<void>;
}

/* ---------- Paylaşımlar (src/lib/social) ---------- */
export type RemoteSocialAccount = { network: Network; externalId: string; name: string };
/** Sayılarda null: ağ bu paylaşım için bu ölçüyü vermiyor. */
export type RemotePost = {
  externalId: string; kind: PostKind; caption: string | null; permalink: string | null; publishedAt: Date; thumbnailUrl: string | null;
  views: number | null; reach: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null;
};

/** src/lib/ads/service.ts — sayfalar ve server action'lar yalnızca bunları çağırır. */
export type ActionResult = { ok: true } | { ok: false; error: string };
export interface AdsServiceApi {
  syncAccount(adAccountId: string, range?: DateRange): Promise<ActionResult>;
  syncAll(): Promise<{ ok: number; failed: number }>;
  /** Yetkiyi (rol, müşteri, canManage, bütçe tavanı, LIVE_WRITES_ENABLED) KENDİSİ denetler, audit yazar. */
  changeCampaignStatus(user: SessionUser, campaignId: string, status: "active" | "paused"): Promise<ActionResult>;
  changeCampaignBudget(user: SessionUser, campaignId: string, dailyBudgetMicros: number): Promise<ActionResult>;
}

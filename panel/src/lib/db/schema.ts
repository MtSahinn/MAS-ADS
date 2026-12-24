import { bigint, boolean, customType, date, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export type Role = "admin" | "client";
/** ai: ChatGPT Ads. Google'ın yapay zekâ yerleşimleri Google Ads harcamasının içindedir, ayrıca bildirilmez. */
export type Platform = "google" | "meta" | "tiktok" | "linkedin" | "ai";
/** Reklam değil, kendi paylaşımların okunduğu ağ. */
export type Network = "instagram" | "facebook";
export type PostKind = "image" | "video" | "carousel" | "text";
export type CampaignStatus = "active" | "paused" | "removed";
export type AccountSource = "demo" | "live";
/** city: ilçe/belediye. postal: posta kodu bölgesi. Yalnızca bu ayrıntıyı veren platformlarda dolar (Google). */
export type GeoLevel = "country" | "region" | "city" | "postal";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
/** Para her yerde mikro birimdir: 1 TL = 1.000.000 */
const micros = (name: string) => bigint(name, { mode: "number" });
const bytea = customType<{ data: Uint8Array }>({ dataType: () => "bytea" });

export const customers = pgTable("customers", {
  id: id(),
  name: text("name").notNull(),
  contactEmail: text("contact_email").notNull(),
  active: boolean("active").notNull().default(true),
  /** true ise müşteri kendi kampanyalarını durdurabilir/başlatabilir ve bütçe değiştirebilir. */
  canManage: boolean("can_manage").notNull().default(false),
  /** Müşterinin bir kampanyaya verebileceği en yüksek günlük bütçe. null: müşteri bütçe değiştiremez. */
  maxDailyBudgetMicros: micros("max_daily_budget_micros"),
  /** Tavanın para birimi. Müşteri yalnızca bu para birimindeki hesapların bütçesini değiştirebilir. */
  maxDailyBudgetCurrency: text("max_daily_budget_currency").notNull().default("TRY"),
  createdAt: createdAt(),
});

export const users = pgTable("users", {
  id: id(),
  /** Giriş ID'si; daima büyük harf saklanır. Örn. MUS-1001 */
  loginId: text("login_id").notNull().unique(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  role: text("role").$type<Role>().notNull(),
  /** role = client ise zorunlu, admin ise null */
  customerId: uuid("customer_id").references(() => customers.id, { onDelete: "cascade" }),
  passwordHash: text("password_hash").notNull(),
  mustChangePassword: boolean("must_change_password").notNull().default(true),
  active: boolean("active").notNull().default(true),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index("users_email_idx").on(t.email), index("users_customer_idx").on(t.customerId)]);

export const sessions = pgTable("sessions", {
  /** Çerezdeki rastgele değerin SHA-256 özeti; ham değer saklanmaz. */
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

export const passwordResets = pgTable("password_resets", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
});

export const platformCredentials = pgTable("platform_credentials", {
  id: id(),
  platform: text("platform").$type<Platform>().notNull(),
  label: text("label").notNull(),
  /** AES-256-GCM ile şifreli JSON (lib/crypto.ts). Asla istemciye gönderilmez. */
  encryptedPayload: text("encrypted_payload").notNull(),
  status: text("status").$type<"ok" | "expired" | "error">().notNull().default("ok"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const oauthStates = pgTable("oauth_states", {
  stateHash: text("state_hash").primaryKey(),
  platform: text("platform").$type<Platform>().notNull(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const adAccounts = pgTable("ad_accounts", {
  id: id(),
  customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  platform: text("platform").$type<Platform>().notNull(),
  externalId: text("external_id").notNull(),
  name: text("name").notNull(),
  currency: text("currency").notNull(),
  timezone: text("timezone").notNull().default("Europe/Istanbul"),
  source: text("source").$type<AccountSource>().notNull(),
  /** source = live ise zorunlu */
  credentialId: uuid("credential_id").references(() => platformCredentials.id, { onDelete: "set null" }),
  lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
  lastSyncError: text("last_sync_error"),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("ad_accounts_platform_ext").on(t.platform, t.externalId), index("ad_accounts_customer_idx").on(t.customerId)]);

export const campaigns = pgTable("campaigns", {
  id: id(),
  adAccountId: uuid("ad_account_id").notNull().references(() => adAccounts.id, { onDelete: "cascade" }),
  externalId: text("external_id").notNull(),
  name: text("name").notNull(),
  status: text("status").$type<CampaignStatus>().notNull(),
  objective: text("objective"),
  /** null: bütçe kampanya düzeyinde değil (örn. Meta'da reklam seti bütçesi) → panelden değiştirilemez. */
  dailyBudgetMicros: micros("daily_budget_micros"),
  /** Google'da bütçe ayrı bir kaynaktır. */
  budgetExternalId: text("budget_external_id"),
  /** Birden çok kampanyanın paylaştığı bütçe → panelden değiştirilemez. */
  budgetShared: boolean("budget_shared").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("campaigns_account_ext").on(t.adAccountId, t.externalId)]);

export const dailyMetrics = pgTable("daily_metrics", {
  campaignId: uuid("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
  adAccountId: uuid("ad_account_id").notNull().references(() => adAccounts.id, { onDelete: "cascade" }),
  date: date("date", { mode: "string" }).notNull(),
  impressions: micros("impressions").notNull(),
  clicks: micros("clicks").notNull(),
  costMicros: micros("cost_micros").notNull(),
  conversions: doublePrecision("conversions").notNull(),
  conversionValue: doublePrecision("conversion_value").notNull(),
}, (t) => [primaryKey({ columns: [t.campaignId, t.date] }), index("daily_metrics_account_date").on(t.adAccountId, t.date)]);

export const geoMetrics = pgTable("geo_metrics", {
  adAccountId: uuid("ad_account_id").notNull().references(() => adAccounts.id, { onDelete: "cascade" }),
  date: date("date", { mode: "string" }).notNull(),
  level: text("level").$type<GeoLevel>().notNull(),
  /** country: ISO 3166-1 (NL). region: ISO 3166-2 (NL-ZH). city: CBS belediye kodu (GM0599), Türkiye'de ilçe (TR-34-kadikoy). postal: NL-3011. Eşleşmeyen: "?:<ham ad>" */
  code: text("code").notNull(),
  name: text("name").notNull(),
  impressions: micros("impressions").notNull(),
  clicks: micros("clicks").notNull(),
  costMicros: micros("cost_micros").notNull(),
  /** null: platform bu kırılımda dönüşüm vermiyor (Meta bölge). 0 ile karıştırılmamalı. */
  conversions: doublePrecision("conversions"),
}, (t) => [primaryKey({ columns: [t.adAccountId, t.date, t.level, t.code] })]);

/** Arama ağı anahtar kelimeleri (şimdilik yalnızca Google). Eşleme türleri birleştirilir. */
export const keywordMetrics = pgTable("keyword_metrics", {
  adAccountId: uuid("ad_account_id").notNull().references(() => adAccounts.id, { onDelete: "cascade" }),
  date: date("date", { mode: "string" }).notNull(),
  keyword: text("keyword").notNull(),
  impressions: micros("impressions").notNull(),
  clicks: micros("clicks").notNull(),
  costMicros: micros("cost_micros").notNull(),
  conversions: doublePrecision("conversions").notNull(),
}, (t) => [primaryKey({ columns: [t.adAccountId, t.date, t.keyword] })]);

/** Paylaşımları okunan sayfa ve profiller. */
export const socialAccounts = pgTable("social_accounts", {
  id: id(),
  customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  network: text("network").$type<Network>().notNull(),
  externalId: text("external_id").notNull(),
  name: text("name").notNull(),
  source: text("source").$type<AccountSource>().notNull(),
  credentialId: uuid("credential_id").references(() => platformCredentials.id, { onDelete: "set null" }),
  lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
  lastSyncError: text("last_sync_error"),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("social_accounts_network_ext").on(t.network, t.externalId), index("social_accounts_customer_idx").on(t.customerId)]);

/** Sayılar paylaşımın ömür boyu toplamıdır, günlük değildir. null: ağ bu paylaşım için vermiyor; 0 ile karıştırılmamalı. */
export const socialPosts = pgTable("social_posts", {
  id: id(),
  socialAccountId: uuid("social_account_id").notNull().references(() => socialAccounts.id, { onDelete: "cascade" }),
  externalId: text("external_id").notNull(),
  kind: text("kind").$type<PostKind>().notNull(),
  caption: text("caption"),
  permalink: text("permalink"),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
  /** Küçültülmüş kopya: ağların resim adresleri birkaç günde geçersiz olur. */
  thumbnail: bytea("thumbnail"),
  views: micros("views"),
  reach: micros("reach"),
  likes: micros("likes"),
  comments: micros("comments"),
  shares: micros("shares"),
  saves: micros("saves"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("social_posts_account_ext").on(t.socialAccountId, t.externalId), index("social_posts_published").on(t.socialAccountId, t.publishedAt)]);

export const auditLog = pgTable("audit_log", {
  id: id(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  target: text("target"),
  details: jsonb("details").$type<Record<string, unknown>>(),
  success: boolean("success").notNull().default(true),
}, (t) => [index("audit_customer_at").on(t.customerId, t.at)]);

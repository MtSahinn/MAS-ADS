import type { Platform } from "@/lib/db/schema";
export const PLATFORMS: Platform[] = ["google", "meta", "tiktok", "linkedin", "ai"];
/** API'si panelde yalnızca okunur; kampanyaları buradan değiştirilemez. */
export const isReadOnly = (c: { platform: Platform; demo: boolean }) => !c.demo && (c.platform === "linkedin" || c.platform === "ai");
export const PLATFORM_LABEL: Record<Platform, string> = { google: "Google Ads", meta: "Meta Ads", tiktok: "TikTok Ads", linkedin: "LinkedIn Ads", ai: "AI Ads" };
/** Renk platforma aittir, sıraya değil. Değerler temaya göre globals.css içindedir. */
export const PLATFORM_COLOR: Record<Platform, string> = { google: "var(--p-google)", meta: "var(--p-meta)", tiktok: "var(--p-tiktok)", linkedin: "var(--p-linkedin)", ai: "var(--p-ai)" };

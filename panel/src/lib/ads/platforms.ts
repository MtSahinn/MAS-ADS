import type { Platform } from "@/lib/db/schema";
export const PLATFORMS: Platform[] = ["google", "meta", "tiktok"];
export const PLATFORM_LABEL: Record<Platform, string> = { google: "Google Ads", meta: "Meta Ads", tiktok: "TikTok Ads" };

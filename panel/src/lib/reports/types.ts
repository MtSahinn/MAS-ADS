import type { AccountSource, CampaignStatus, GeoLevel, Platform } from "@/lib/db/schema";
import type { Metrics } from "./metrics";

export type DailyPoint = Metrics & { date: string };
export type PlatformRow = Metrics & { platform: Platform };
export type CampaignRow = Metrics & {
  id: string; name: string; status: CampaignStatus; platform: Platform; accountName: string; demo: boolean;
  dailyBudgetMicros: number | null; budgetShared: boolean;
};
export type GeoRow = Metrics & {
  code: string; name: string;
  /** Bölgeye katkı veren en az bir platform dönüşüm bildirmedi; conversions kısmi toplamdır. */
  conversionsPartial: boolean;
  /** Üst birimlerin kodları, yakından uzağa (mahalle: ilçe, il). Üst birimin adı da okunur metin olarak place'tedir. */
  parents: string[]; place: string | null;
};
export type GeoReport = {
  level: GeoLevel; rows: GeoRow[];
  /** Bu düzeyde veri gönderen platformlar. */
  platforms: Platform[];
  /** Bu düzeyde dönüşüm bildirmeyen ve bildiren platformlar. */
  withoutConversions: Platform[]; withConversions: Platform[];
};
export type AccountStatus = {
  id: string; name: string; platform: Platform; currency: string; source: AccountSource; lastSyncAt: Date | null; syncFailed: boolean;
  /** Teknik ayrıntı; yalnızca yönetici için doldurulur. */
  syncError: string | null;
};
export type CurrencyOption = { currency: string; costMicros: number };

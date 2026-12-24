/**
 * Örnek müşteriler ve demo reklam hesapları: npm run db:seed
 * Yeniden çalıştırılabilir; var olan müşteri ayarlarına dokunmaz. Kullanıcı (giriş) OLUŞTURMAZ.
 */
import { assertEmbeddedDbFree, databaseLabel, loadEnv } from "./env";
import type { Platform } from "../src/lib/db/schema";

type SeedAccount = { platform: Platform; currency: string; timezone?: string; suffix?: string };
const CUSTOMERS: { id: string; name: string; contactEmail: string; canManage: boolean; maxDailyBudgetMicros: number | null; accounts: SeedAccount[] }[] = [
  {
    id: "a0000000-0000-4000-8000-000000000001", name: "Örnek Mobilya", contactEmail: "mobilya@example.com", canManage: true, maxDailyBudgetMicros: 3_000_000_000,
    accounts: [{ platform: "google", currency: "TRY" }, { platform: "meta", currency: "TRY" }, { platform: "tiktok", currency: "TRY" }],
  },
  {
    id: "a0000000-0000-4000-8000-000000000002", name: "Örnek Diş Kliniği", contactEmail: "klinik@example.com", canManage: false, maxDailyBudgetMicros: null,
    accounts: [{ platform: "google", currency: "TRY" }, { platform: "meta", currency: "TRY" }],
  },
  {
    id: "a0000000-0000-4000-8000-000000000003", name: "Örnek Tekstil İhracat", contactEmail: "tekstil@example.com", canManage: false, maxDailyBudgetMicros: null,
    accounts: [{ platform: "google", currency: "TRY" }, { platform: "google", currency: "EUR", timezone: "Europe/Amsterdam", suffix: " Avrupa" }, { platform: "meta", currency: "EUR", timezone: "Europe/Amsterdam" }],
  },
];

async function main() {
  loadEnv();
  if (process.env.DATABASE_URL && !process.argv.includes("--force")) {
    throw new Error("DATABASE_URL tanımlı: bu gerçek bir veritabanı olabilir. Örnek veri yüklemek istediğinizden eminseniz --force ekleyin.");
  }
  await assertEmbeddedDbFree(process.env.APP_URL || "http://localhost:3100");
  console.log(`Hedef: ${databaseLabel()}`);
  const [{ getDb, t }, { syncAccount }, { PLATFORM_LABEL }] = await Promise.all([
    import("../src/lib/db"), import("../src/lib/ads/service"), import("../src/lib/ads/platforms"),
  ]);
  const db = await getDb();
  for (const { accounts, ...customer } of CUSTOMERS) {
    await db.insert(t.customers).values(customer).onConflictDoNothing();
    for (const { suffix = "", ...a } of accounts) {
      const externalId = `demo-ornek-${customer.id.slice(-1)}-${a.platform}-${a.currency.toLowerCase()}`;
      const values = { ...a, externalId, customerId: customer.id, name: `${customer.name} ${PLATFORM_LABEL[a.platform]}${suffix} (demo)`, source: "demo" as const };
      const [row] = await db.insert(t.adAccounts).values(values)
        .onConflictDoUpdate({ target: [t.adAccounts.platform, t.adAccounts.externalId], set: { name: values.name } }).returning({ id: t.adAccounts.id });
      const r = await syncAccount(row!.id);
      if (!r.ok) throw new Error(`${values.name}: ${r.error}`);
      console.log(`Hazır: ${values.name}`);
    }
  }
  console.log("Örnek veri yüklendi. Giriş hesabı oluşturulmadı; yönetici için: npm run admin:create");
}

main().then(() => process.exit(0), (e) => { console.error(e instanceof Error ? e.message : "Örnek veri yüklenemedi."); process.exit(1); });

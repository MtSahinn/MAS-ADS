import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { t, type Db } from "@/lib/db";
import { addDays, todayInIstanbul } from "@/lib/reports/range";
import { freshDb, makeCustomer } from "./helpers/db";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }), usePathname: () => "/panel", unstable_rethrow() {} }));
vi.mock("@/app/panel/actions", () => ({ setCampaignStatusAction: vi.fn(), setCampaignBudgetAction: vi.fn(), syncAccountAction: vi.fn() }));
const { Dashboard } = await import("@/components/panel/dashboard");

let db: Db;
const html = async (customer: Parameters<typeof Dashboard>[0]["customer"], isAdmin: boolean, searchParams = {}) => {
  const s = await renderToReadableStream(createElement(Dashboard, { customer, isAdmin, searchParams }));
  await s.allReady;
  return (await new Response(s).text()).replace(/<!-- -->/g, "");
};

beforeAll(async () => { db = await freshDb(); });

describe("müşteri paneli", () => {
  it("hesap yoksa yol gösterir", async () => {
    const c = await makeCustomer(db, { name: "Boş" });
    expect(await html(c, false)).toContain("Henüz reklam hesabı bağlanmadı");
    expect(await html(c, true)).toContain("/admin/baglantilar");
  });

  it("yetkiye göre düğmeleri gösterir, teknik hatayı müşteriden saklar", async () => {
    const c = await makeCustomer(db, { name: "Deneme" });
    const [a] = await db.insert(t.adAccounts).values({ customerId: c.id, platform: "meta", externalId: "1", name: "Hesap", currency: "TRY", source: "demo", lastSyncError: "GIZLI_AYRINTI", lastSyncAt: new Date() }).returning();
    const [k] = await db.insert(t.campaigns).values({ adAccountId: a!.id, externalId: "1", name: "Yaz Kampanyası", status: "active", dailyBudgetMicros: 250_000_000 }).returning();
    const date = addDays(todayInIstanbul(), -2);
    await db.insert(t.dailyMetrics).values({ adAccountId: a!.id, campaignId: k!.id, date, impressions: 1000, clicks: 50, costMicros: 123_450_000, conversions: 0, conversionValue: 0 });
    await db.insert(t.geoMetrics).values([
      { adAccountId: a!.id, date, level: "region", code: "TR-34", name: "İstanbul", impressions: 900, clicks: 40, costMicros: 100_000_000, conversions: null },
      { adAccountId: a!.id, date, level: "region", code: "?:Belirsiz Yer", name: "Belirsiz Yer", impressions: 100, clicks: 10, costMicros: 23_450_000, conversions: null }]);

    const viewer = await html(c, false);
    for (const s of ["₺123,45", "Yaz Kampanyası", "İstanbul", "Belirsiz Yer", "Demo veri", "son veri güncellemesi başarısız", "—"]) expect(viewer).toContain(s);
    expect(viewer).not.toContain("GIZLI_AYRINTI");
    expect(viewer).not.toContain("Duraklat<");
    expect(viewer).not.toContain("Verileri güncelle");

    const noCap = await html({ ...c, canManage: true }, false);
    expect(noCap).toContain("Duraklat<");
    expect(noCap).not.toContain("bütçeyi değiştir");
    expect(await html({ ...c, canManage: true, maxDailyBudgetMicros: 1_000_000_000 }, false)).toContain("bütçeyi değiştir");

    const admin = await html(c, true);
    for (const s of ["GIZLI_AYRINTI", "Duraklat<", "Verileri güncelle"]) expect(admin).toContain(s);

    expect(await html(c, false, { platform: "tiktok" })).toContain("Bu platformda bağlı hesap yok");
    expect(await html(c, false, { aralik: "ozel", baslangic: "2024-01-01", bitis: "2024-01-05" })).toContain("Bu dönemde veri yok");
  });
});

import { asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Empty } from "@/components/panel/empty";
import { PostFilters } from "@/components/panel/post-filters";
import { PostList } from "@/components/panel/post-list";
import { buttonClass, Card, Notice, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { getDb, t } from "@/lib/db";
import type { SearchParams } from "@/lib/reports/range";
import { parsePostFilters } from "@/lib/social/filters";
import { listPosts, listSocialAccounts } from "@/lib/social/queries";
import { Connections, DemoForm, LinkedAccounts, RemoteAccounts } from "./accounts";

export const metadata: Metadata = { title: "Paylaşımlar" };
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  ayar: "Bağlantı başlatılamadı: Meta ayarları eksik. Eksik değişkenler aşağıda yazıyor.",
  durum: "Bağlantı isteğinin süresi dolmuş veya daha önce kullanılmış. Yeniden deneyin.",
  iptal: "Facebook'ta izin verilmedi; bağlantı kurulmadı.",
  takas: "Meta bağlantıyı onaylamadı. Uygulama kimliğini, gizli anahtarı ve yönlendirme adresini kontrol edip yeniden deneyin.",
};

export default async function AdminPostsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAdmin();
  const q = await searchParams;
  const filters = parsePostFilters(q);
  const db = await getDb();
  const c = t.platformCredentials;
  const [accounts, { rows, total }, customers, connections] = await Promise.all([
    listSocialAccounts(null),
    listPosts(filters.customerId, filters),
    db.select({ id: t.customers.id, name: t.customers.name }).from(t.customers).orderBy(asc(t.customers.name)),
    // Şifreli içerik bilerek seçilmez.
    db.select({ id: c.id, label: c.label, status: c.status, expiresAt: c.expiresAt }).from(c).where(eq(c.platform, "meta")).orderBy(asc(c.createdAt)),
  ]);
  const error = typeof q.hata === "string" ? ERRORS[q.hata] : undefined;
  const open = connections.find((x) => x.id === q.baglanti);
  const owners = customers.filter((x) => x.id === filters.customerId || accounts.some((a) => a.customerId === x.id));

  return (
    <div className="space-y-6">
      <PageHeader title="Paylaşımlar" description="Instagram ve Facebook paylaşımlarının izlenme ve etkileşim sayıları.">
        {accounts.length > 0 && <a href="#hesaplar" className={buttonClass("secondary")}>Hesapları yönet</a>}
      </PageHeader>
      {error && <Notice tone="bad">{error}</Notice>}
      {q.tamam === "baglandi" && open && <Notice tone="good">Bağlantı kuruldu. Aşağıdan sayfa ve profilleri müşterilere atayın.</Notice>}
      {open && (
        <Card title={`${open.label}: erişilebilen sayfa ve profiller`}>
          <Suspense key={open.id} fallback={<p role="status" className="text-sm text-soluk">Hesaplar Meta&apos;dan alınıyor…</p>}>
            <RemoteAccounts credentialId={open.id} customers={customers} linked={accounts} />
          </Suspense>
        </Card>
      )}

      {accounts.length === 0 ? <Empty title="Henüz bağlı sayfa yok">Instagram profilinizi veya Facebook sayfanızı bağladığınızda paylaşımlar burada listelenir. Aşağıdaki adımları izleyin ya da demo hesapla deneyin.</Empty> : (
        <div>
          <PostFilters filters={filters} networks={[...new Set(accounts.map((a) => a.network))]} customers={owners}>
            {rows.length === 0 ? <Empty title="Paylaşım bulunamadı">Bu seçime uyan paylaşım yok. Dönemi, ağı veya müşteriyi değiştirin. Hesap yeni bağlandıysa bir dakika sonra sayfayı yenileyin.</Empty>
              : <PostList rows={rows} total={total} filters={filters} path="/admin/paylasimlar" showCustomer />}
          </PostFilters>
        </div>
      )}

      <div id="hesaplar" className="scroll-mt-4 space-y-4">
        <LinkedAccounts accounts={accounts} />
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Connections connections={connections} showSetup={!open && !accounts.some((a) => a.source === "live")} />
          <DemoForm customers={customers} />
        </div>
      </div>
    </div>
  );
}

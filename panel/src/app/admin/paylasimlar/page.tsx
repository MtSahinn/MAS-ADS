import { asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Empty } from "@/components/panel/empty";
import { PostCustomer } from "@/components/panel/post-customer";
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
  const db = await getDb();
  const customers = await db.select({ id: t.customers.id, name: t.customers.name }).from(t.customers).orderBy(asc(t.customers.name));
  const asked = parsePostFilters(q);
  // Silinmiş veya hatalı müşteri kimliği "Tüm müşteriler" sayılır.
  const customer = customers.find((x) => x.id === asked.customerId) ?? null;
  const filters = { ...asked, customerId: customer?.id ?? null };
  const c = t.platformCredentials;
  const [allAccounts, { rows, total }, connections] = await Promise.all([
    listSocialAccounts(null),
    listPosts(filters.customerId, filters),
    // Şifreli içerik bilerek seçilmez.
    db.select({ id: c.id, label: c.label, status: c.status, expiresAt: c.expiresAt }).from(c).where(eq(c.platform, "meta")).orderBy(asc(c.createdAt)),
  ]);
  const error = typeof q.hata === "string" ? ERRORS[q.hata] : undefined;
  const open = connections.find((x) => x.id === q.baglanti);
  const accounts = customer ? allAccounts.filter((a) => a.customerId === customer.id) : allAccounts;

  return (
    <div className="space-y-6">
      <PageHeader title="Paylaşımlar" description="Instagram ve Facebook paylaşımlarının izlenme ve etkileşim sayıları.">
        {accounts.length > 0 && <a href="#hesaplar" className={buttonClass("secondary")}>Hesapları yönet</a>}
      </PageHeader>
      {customers.length > 0 && <PostCustomer filters={filters} customers={customers} accounts={accounts} />}
      {error && <Notice tone="bad">{error}</Notice>}
      {q.tamam === "baglandi" && open && <Notice tone="good">Bağlantı kuruldu. Aşağıdan sayfa ve profilleri müşterilere atayın.</Notice>}
      {open && (
        <Card title={`${open.label}: erişilebilen sayfa ve profiller`}>
          <Suspense key={`${open.id}-${filters.customerId}`} fallback={<p role="status" className="text-sm text-soluk">Hesaplar Meta&apos;dan alınıyor…</p>}>
            <RemoteAccounts credentialId={open.id} customers={customers} linked={allAccounts} selected={filters.customerId} />
          </Suspense>
        </Card>
      )}

      {accounts.length === 0 ? <Empty title={customer ? `${customer.name} için bağlı sayfa yok` : "Henüz bağlı sayfa yok"}>Instagram profilinizi veya Facebook sayfanızı bağladığınızda paylaşımlar burada listelenir. Aşağıdaki adımları izleyin ya da demo hesapla deneyin.</Empty> : (
        <div>
          <PostFilters filters={filters} networks={[...new Set(accounts.map((a) => a.network))]}>
            {rows.length === 0 ? <Empty title="Paylaşım bulunamadı">Bu seçime uyan paylaşım yok. Dönemi veya ağı değiştirin. Hesap yeni bağlandıysa bir dakika sonra sayfayı yenileyin.</Empty>
              : <PostList rows={rows} total={total} filters={filters} path="/admin/paylasimlar" showCustomer={!customer} />}
          </PostFilters>
        </div>
      )}

      <div id="hesaplar" className="scroll-mt-4 space-y-4">
        <LinkedAccounts accounts={accounts} />
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Connections connections={connections} customerId={filters.customerId} showSetup={!open && !allAccounts.some((a) => a.source === "live")} />
          <DemoForm key={filters.customerId} customers={customers} selected={filters.customerId} />
        </div>
      </div>
    </div>
  );
}

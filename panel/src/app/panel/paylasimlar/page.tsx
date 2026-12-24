import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Empty } from "@/components/panel/empty";
import { PostFilters } from "@/components/panel/post-filters";
import { PostList } from "@/components/panel/post-list";
import { Notice, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { formatStamp } from "@/lib/reports/format";
import type { SearchParams } from "@/lib/reports/range";
import { parsePostFilters } from "@/lib/social/filters";
import { listPosts, listSocialAccounts } from "@/lib/social/queries";

export const metadata: Metadata = { title: "Paylaşımlar" };
export const dynamic = "force-dynamic";

export default async function ClientPostsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser();
  if (user.role === "admin") redirect("/admin/paylasimlar");
  if (!user.customerId) notFound();
  // Müşteri kimliği yalnızca oturumdan gelir; adresteki "musteri" yok sayılır.
  const filters = { ...parsePostFilters(await searchParams), customerId: null };
  const [accounts, { rows, total }] = await Promise.all([listSocialAccounts(user.customerId), listPosts(user.customerId, filters)]);
  const oldest = accounts.map((a) => a.lastSyncAt).filter((d): d is Date => d !== null).sort((a, b) => a.getTime() - b.getTime())[0];

  return (
    <>
      <PageHeader title="Paylaşımlar" description={oldest ? `Instagram ve Facebook paylaşımlarınız. Son güncelleme: ${formatStamp(oldest)}.` : "Instagram ve Facebook paylaşımlarınız."} />
      {accounts.length === 0 ? (
        <Empty title="Henüz bağlı sayfa yok">Instagram profiliniz veya Facebook sayfanız bağlandığında paylaşımlarınız ve izlenme sayıları burada görünür. Bağlamak için yöneticinize yazın.</Empty>
      ) : (
        <>
          {accounts.some((a) => a.lastSyncError) && <div className="mb-5"><Notice tone="warn">Son güncellemede bazı sayılar alınamadı. Aşağıdaki sayılar eski veya eksik olabilir.</Notice></div>}
          <PostFilters filters={filters} networks={[...new Set(accounts.map((a) => a.network))]}>
            {rows.length === 0 ? <Empty title="Paylaşım bulunamadı">Bu seçime uyan paylaşım yok. Dönemi veya ağı değiştirin.</Empty>
              : <PostList rows={rows} total={total} filters={filters} path="/panel/paylasimlar" showCustomer={false} />}
          </PostFilters>
        </>
      )}
    </>
  );
}

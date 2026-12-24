import type { Metadata } from "next";
import Link from "next/link";
import { AccountList, PlatformRow } from "@/components/panel/accounts";
import { Empty } from "@/components/panel/empty";
import { Badge, buttonClass, Card, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { getCustomerChoice } from "@/lib/customer-choice";
import { getAllAccounts, getCredentialPlatforms, platformStates } from "@/lib/reports/accounts";
import { syncSocialAccountAction } from "./actions";

export const metadata: Metadata = { title: "Bağlı hesaplar" };

export default async function AccountsPage() {
  await requireAdmin();
  const [all, credentials, { selected }] = await Promise.all([getAllAccounts(), getCredentialPlatforms(), getCustomerChoice()]);
  const businesses = selected ? all.filter((b) => b.id === selected.id) : all;
  return (
    <>
      <PageHeader title="Bağlı hesaplar" description={selected ? `${selected.name} için verisi okunan reklam ve paylaşım hesapları.` : "Verisi okunan reklam ve paylaşım hesapları, işletmelere göre."}>
        <Link href="/admin/baglantilar" className={buttonClass()}>Hesap bağla</Link>
      </PageHeader>
      <PlatformRow states={platformStates(businesses.flatMap((b) => b.ads), credentials)} />
      {businesses.length === 0
        ? <Empty title="Henüz müşteri yok" action={<Link href="/admin/musteriler/yeni" className={buttonClass()}>Müşteri ekle</Link>}>Hesaplar bir işletmeye bağlanır. Önce işletmeyi ekleyin.</Empty>
        : (
          <div className="space-y-4">
            {businesses.map((b) => (
              <Card key={b.id} title={<span className="flex flex-wrap items-center gap-2 break-words">{b.name}{!b.active && <Badge>Pasif</Badge>}</span>}
                action={<Link href={`/admin/panel/${b.id}`} aria-label={`${b.name}: raporu aç`} className="inline-flex min-h-10 items-center text-sm text-ana hover:underline">Raporu aç</Link>}>
                {b.ads.length + b.social.length === 0
                  ? <p className="text-sm text-soluk">Bu işletmeye bağlı hesap yok.</p>
                  : <AccountList ads={b.ads} social={b.social} syncSocial={syncSocialAccountAction} />}
              </Card>
            ))}
          </div>
        )}
    </>
  );
}

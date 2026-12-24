import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AccountList, PlatformRow } from "@/components/panel/accounts";
import { Empty } from "@/components/panel/empty";
import { buttonClass, Card, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { getOwnAccounts, platformStates } from "@/lib/reports/accounts";

export const metadata: Metadata = { title: "Bağlı hesaplar" };

export default async function OwnAccountsPage() {
  const user = await requireUser();
  if (user.role === "admin") redirect("/admin/hesaplar");
  // Müşteri kimliği yalnızca oturumdan gelir.
  if (!user.customerId) notFound();
  const { ads, social } = await getOwnAccounts(user.customerId);
  return (
    <>
      <PageHeader title="Bağlı hesaplar" description="Raporlarınızda verisi okunan reklam ve paylaşım hesapları.">
        <Link href="/panel" className={buttonClass("secondary")}>Raporu aç</Link>
      </PageHeader>
      <PlatformRow states={platformStates(ads)} />
      {ads.length + social.length === 0
        ? <Empty title="Henüz hesap bağlanmadı">Ajansınız hesaplarınızı bağladığında burada görünür.</Empty>
        : <Card><AccountList ads={ads} social={social} /></Card>}
    </>
  );
}

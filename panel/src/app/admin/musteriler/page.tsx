import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Button, Card, Field, PageHeader, buttonClass } from "@/components/ui";
import { Select } from "@/components/ui/select";
import { listCustomers, type CustomerStatus } from "@/lib/auth/customers";
import { requireAdmin } from "@/lib/auth/session";
import { formatDate } from "./format";

export const metadata: Metadata = { title: "Müşteri Yönetimi" };
const STATUS: Record<CustomerStatus, string> = { hepsi: "Tümü", aktif: "Aktif", pasif: "Pasif" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 100) : "";
  const status: CustomerStatus = params.durum === "aktif" || params.durum === "pasif" ? params.durum : "hepsi";
  const rows = await listCustomers(q, status);
  const filtered = q !== "" || status !== "hepsi";
  return (
    <>
      <PageHeader title="Müşteri Yönetimi" description="Giriş hesapları ve yetkiler.">
        <Link href="/admin/musteriler/yeni" className={buttonClass()}>Yeni müşteri</Link>
      </PageHeader>
      <form className="mb-4 flex flex-wrap items-end gap-3" role="search">
        <Field id="q" name="q" type="search" label="Ara" placeholder="Ad, ID veya e-posta" defaultValue={q} maxLength={100} className="min-w-0 flex-1 basis-56" />
        <div>
          <label htmlFor="durum" className="mb-1.5 block text-sm font-medium">Durum</label>
          <Select id="durum" name="durum" label="Durum" defaultValue={status} options={Object.entries(STATUS).map(([value, label]) => ({ value, label }))} className="h-11 min-w-28" />
        </div>
        <Button type="submit" variant="secondary" className="h-11">Filtrele</Button>
      </form>
      <Card>
        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-soluk">
            {filtered ? <>Bu filtreye uyan müşteri yok. <Link href="/admin/musteriler" className="text-ana underline">Filtreyi temizle</Link></> : "Henüz müşteri yok. İlk müşteriyi \"Yeni müşteri\" ile ekleyin."}
          </p>
        ) : (
          <ul className="divide-y divide-cizgi">
            {rows.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1 basis-60">
                  <Link href={`/admin/musteriler/${c.id}`} className="font-medium text-ana underline-offset-4 hover:underline">{c.name}</Link>
                  <p className="truncate text-sm text-soluk">{c.loginId ?? "Giriş hesabı yok"} · {c.contactEmail}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Badge tone={c.active ? "good" : "bad"}>{c.active ? "Aktif" : "Pasif"}</Badge>
                  <Badge>{c.canManage ? "Yönetebilir" : "Yalnızca görüntüler"}</Badge>
                </div>
                <p className="sayi text-sm text-soluk sm:w-56 sm:text-right">{c.accountCount} reklam hesabı<br />Son giriş: {formatDate(c.lastLoginAt)}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

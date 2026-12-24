"use client";
import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { Select } from "@/components/ui/select";
import type { Network } from "@/lib/db/schema";
import { PAGE_SIZE, postQuery, type PostFilters } from "@/lib/social/filters";
import { NETWORK_LABEL } from "@/lib/social/networks";

const ALL = "hepsi";
type Props = { filters: PostFilters; customers: { id: string; name: string }[]; accounts: { id: string; name: string; network: Network }[] };

/** Sayfadaki her şey (liste, bağlı hesaplar, atama formları) burada seçilen müşteriye göredir. */
export function PostCustomer({ filters, customers, accounts }: Props) {
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  // Ağ süzgeci taşınmaz: yeni müşterinin o ağda hesabı olmayabilir.
  const go = (id: string) => start(() => router.push(`${path}${postQuery({ ...filters, customerId: id === ALL ? null : id, network: null, limit: PAGE_SIZE })}`, { scroll: false }));
  return (
    <section aria-label="Müşteri seçimi" className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 rounded-[var(--radius-kart)] bg-yuzey p-5">
      <div className="w-full sm:w-auto sm:min-w-80">
        <p className="mb-1.5 text-sm text-soluk">Hangi müşterinin paylaşımları? <span role="status">{pending ? "Yükleniyor…" : ""}</span></p>
        <Select label="Müşteri" value={filters.customerId ?? ALL} onChange={go} className="h-12 w-full font-baslik text-xl font-semibold"
          options={[{ value: ALL, label: "Tüm müşteriler" }, ...customers.map((c) => ({ value: c.id, label: c.name }))]} />
      </div>
      {filters.customerId && (
        <div className="min-w-0 text-sm sm:text-right">
          <p className="text-soluk">Bağlı sayfa ve profiller</p>
          {accounts.length === 0 ? <p className="mt-0.5">Henüz yok</p> : accounts.map((a) => <p key={a.id} className="mt-0.5 break-words">{NETWORK_LABEL[a.network]}: <span className="font-medium">{a.name}</span></p>)}
        </div>
      )}
    </section>
  );
}

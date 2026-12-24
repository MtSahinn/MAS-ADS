"use client";
import { usePathname, useRouter } from "next/navigation";
import { useTransition, type ReactNode } from "react";
import { Select } from "@/components/ui/select";
import type { Network } from "@/lib/db/schema";
import { PAGE_SIZE, PERIOD_LABEL, PERIODS, postQuery, SORT_LABEL, SORTS, type Period, type PostFilters as Filters, type PostSort } from "@/lib/social/filters";
import { NETWORK_LABEL, NETWORKS } from "@/lib/social/networks";

type Props = { filters: Filters; networks: Network[]; /** Yalnızca yönetici sayfasında dolu. */ customers?: { id: string; name: string }[]; children: ReactNode };

/** Süzgeçler ve kapsadığı liste. Yeni liste gelirken önceki görünüm soluk halde yerinde kalır. */
export function PostFilters({ filters, networks, customers = [], children }: Props) {
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  const go = (patch: Partial<Filters>) => start(() => router.push(`${path}${postQuery({ ...filters, limit: PAGE_SIZE, ...patch })}`, { scroll: false }));
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {(customers.length > 1 || filters.customerId) && (
          <Select label="Müşteri" value={filters.customerId ?? "hepsi"} onChange={(v) => go({ customerId: v === "hepsi" ? null : v })} className="max-w-full"
            options={[{ value: "hepsi", label: "Tüm müşteriler" }, ...customers.map((c) => ({ value: c.id, label: c.name }))]} />
        )}
        {(networks.length > 1 || filters.network) && (
          <Select label="Ağ" value={filters.network ?? "hepsi"} onChange={(v) => go({ network: v === "hepsi" ? null : v as Network })}
            options={[{ value: "hepsi", label: "Tüm ağlar" }, ...NETWORKS.map((n) => ({ value: n as string, label: NETWORK_LABEL[n] }))]} />
        )}
        <Select label="Yayın tarihi" value={filters.period} onChange={(v) => go({ period: v as Period })} options={PERIODS.map((p) => ({ value: p, label: PERIOD_LABEL[p] }))} />
        <Select label="Sıralama" value={filters.sort} onChange={(v) => go({ sort: v as PostSort })} options={SORTS.map((s) => ({ value: s, label: SORT_LABEL[s] }))} />
        <span role="status" className="text-sm text-soluk">{pending ? "Yükleniyor…" : ""}</span>
      </div>
      <div aria-busy={pending} className={`transition-opacity ${pending ? "opacity-55" : ""}`}>{children}</div>
    </>
  );
}

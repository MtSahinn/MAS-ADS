"use client";
import type { Network } from "@/lib/db/schema";
import { NETWORK_LABEL } from "@/lib/social/networks";
import { CustomerSelect, useCustomerChoice } from "./customer-choice";

/** Üst çubuktaki seçimin belirgin hali: liste, bağlı hesaplar ve atama formları bu müşteriye göredir. */
export function PostCustomer({ accounts }: { accounts: { id: string; name: string; network: Network }[] }) {
  const { selected } = useCustomerChoice();
  return (
    <section aria-label="Müşteri seçimi" className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 rounded-[var(--radius-kart)] bg-yuzey p-5">
      <div className="w-full sm:w-auto sm:min-w-80">
        <p className="mb-1.5 text-sm text-soluk">Hangi müşterinin paylaşımları?</p>
        <CustomerSelect className="h-12 w-full font-baslik text-xl font-semibold" />
      </div>
      {selected && (
        <div className="min-w-0 text-sm sm:text-right">
          <p className="text-soluk">Bağlı sayfa ve profiller</p>
          {accounts.length === 0 ? <p className="mt-0.5">Henüz yok</p> : accounts.map((a) => <p key={a.id} className="mt-0.5 break-words">{NETWORK_LABEL[a.network]}: <span className="font-medium">{a.name}</span></p>)}
        </div>
      )}
    </section>
  );
}

import type { ReactNode } from "react";
import { CustomerChoiceBody, CustomerChoiceProvider, CustomerSelect } from "@/components/panel/customer-choice";
import { AppShell } from "@/components/panel/shell";
import { requireAdmin } from "@/lib/auth/session";
import { getCustomerChoice } from "@/lib/customer-choice";

const NAV = [
  { href: "/admin", label: "Özet", exact: true, also: ["/admin/panel/"] },
  { href: "/admin/harita", label: "Harita" },
  { href: "/admin/paylasimlar", label: "Paylaşımlar" },
  { href: "/admin/hesaplar", label: "Bağlı hesaplar", also: ["/admin/baglantilar"] },
  { href: "/admin/musteriler", label: "Müşteri Yönetimi" },
];

/** Düzen sayfayı korumaz; her yönetici sayfası requireAdmin'i ayrıca çağırır. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requireAdmin();
  const { customers, selected } = await getCustomerChoice();
  return (
    <CustomerChoiceProvider customers={customers} selected={selected?.id ?? null}>
      <AppShell home="/admin" userName={user.name} nav={NAV} tools={customers.length > 0 && <CustomerSelect className="w-full font-medium sm:w-56" />}>
        <CustomerChoiceBody>{children}</CustomerChoiceBody>
      </AppShell>
    </CustomerChoiceProvider>
  );
}

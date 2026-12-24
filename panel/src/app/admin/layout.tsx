import type { ReactNode } from "react";
import { AppShell } from "@/components/panel/shell";
import { requireAdmin } from "@/lib/auth/session";

const NAV = [
  { href: "/admin", label: "Özet", exact: true, also: ["/admin/panel/"] },
  { href: "/admin/musteriler", label: "Müşteri Yönetimi" },
  { href: "/admin/paylasimlar", label: "Paylaşımlar" },
  { href: "/admin/hesaplar", label: "Bağlı hesaplar", also: ["/admin/baglantilar"] },
];

/** Düzen sayfayı korumaz; her yönetici sayfası requireAdmin'i ayrıca çağırır. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requireAdmin();
  return <AppShell home="/admin" userName={user.name} nav={NAV}>{children}</AppShell>;
}

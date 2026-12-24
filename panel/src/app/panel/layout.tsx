import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AppShell } from "@/components/panel/shell";
import { requireUser } from "@/lib/auth/session";

const NAV = [
  { href: "/panel", label: "Raporum", exact: true },
  { href: "/panel/paylasimlar", label: "Paylaşımlar" },
  { href: "/panel/hesaplar", label: "Bağlı hesaplar" },
];

/** Düzen sayfayı korumaz; her sayfa oturumu ayrıca denetler. */
export default async function PanelLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  if (user.role === "admin") redirect("/admin");
  return <AppShell home="/panel" userName={user.name} nav={NAV}>{children}</AppShell>;
}

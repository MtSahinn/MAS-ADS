import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Dashboard } from "@/components/panel/dashboard";
import { requireUser } from "@/lib/auth/session";
import { getCustomer } from "@/lib/reports/queries";
import type { SearchParams } from "@/lib/reports/range";

export const metadata: Metadata = { title: "Reklam raporum" };

export default async function PanelPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser();
  if (user.role === "admin") redirect("/admin");
  // Müşteri kimliği yalnızca oturumdan gelir; adres çubuğundan asla okunmaz.
  const customer = user.customerId ? await getCustomer(user.customerId) : null;
  if (!customer) notFound();
  return <Dashboard customer={customer} isAdmin={false} searchParams={await searchParams} />;
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Dashboard } from "@/components/panel/dashboard";
import { requireAdmin, requireCustomerAccess } from "@/lib/auth/session";
import { getCustomer } from "@/lib/reports/queries";
import type { SearchParams } from "@/lib/reports/range";

export const metadata: Metadata = { title: "Müşteri raporu" };

export default async function AdminCustomerPage({ params, searchParams }: { params: Promise<{ customerId: string }>; searchParams: Promise<SearchParams> }) {
  await requireAdmin();
  const { customerId } = await params;
  if (!z.guid().safeParse(customerId).success) notFound();
  await requireCustomerAccess(customerId);
  const customer = await getCustomer(customerId);
  if (!customer) notFound();
  return (
    <>
      <p className="mb-3 text-sm"><Link href="/admin" className="text-ana hover:underline"><span aria-hidden="true">← </span>Tüm müşteriler</Link></p>
      <Dashboard customer={customer} isAdmin searchParams={await searchParams} />
    </>
  );
}

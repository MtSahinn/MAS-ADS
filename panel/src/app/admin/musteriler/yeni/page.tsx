import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader, buttonClass } from "@/components/ui";
import { suggestLoginId } from "@/lib/auth/customers";
import { requireAdmin } from "@/lib/auth/session";
import { NewCustomerForm } from "../customer-form";

export const metadata: Metadata = { title: "Yeni müşteri" };

export default async function Page() {
  await requireAdmin();
  return (
    <>
      <PageHeader title="Yeni müşteri" description="Kayıttan sonra geçici şifre bir kez gösterilir.">
        <Link href="/admin/musteriler" className={buttonClass("secondary")}>Müşteri listesi</Link>
      </PageHeader>
      <Card className="max-w-xl"><NewCustomerForm suggestedId={await suggestLoginId()} /></Card>
    </>
  );
}

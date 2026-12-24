import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, PageHeader, buttonClass } from "@/components/ui";
import { PLATFORM_LABEL } from "@/lib/ads/platforms";
import { customerAdAccounts, customerAudit, getCustomer, getCustomerLogin } from "@/lib/auth/customers";
import { microsToInput } from "@/lib/auth/money";
import { requireAdmin } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/session-store";
import { EditCustomerForm } from "../customer-form";
import { actionLabel, describe, formatDate } from "../format";
import { AccessControls } from "./access-controls";

export const metadata: Metadata = { title: "Müşteri" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [customer, login, accounts, log] = await Promise.all([getCustomer(id), getCustomerLogin(id), customerAdAccounts(id), customerAudit(id)]);
  if (!customer) notFound();
  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">{customer.name}<Badge tone={customer.active ? "good" : "bad"}>{customer.active ? "Aktif" : "Pasif"}</Badge></span>}
        description={login ? <>Giriş ID: <span className="font-mono">{login.loginId}</span> · Son giriş: {formatDate(login.lastLoginAt)}</> : "Bu müşterinin giriş hesabı yok."}
      >
        <Link href="/admin/musteriler" className={buttonClass("secondary")}>Müşteri listesi</Link>
        <Link href={`/admin/panel/${customer.id}`} className={buttonClass()}>Raporları aç</Link>
      </PageHeader>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card title="Bilgiler ve yetki">
          <EditCustomerForm customerId={customer.id} initial={{ name: customer.name, email: login?.email ?? customer.contactEmail, canManage: customer.canManage, maxDailyBudget: microsToInput(customer.maxDailyBudgetMicros), budgetCurrency: customer.maxDailyBudgetCurrency, loginId: "" }} />
        </Card>
        <Card title="Erişim"><AccessControls customerId={customer.id} active={customer.active} hasLogin={!!login} /></Card>
        <Card title="Reklam hesapları">
          {accounts.length === 0 ? <p className="text-sm text-soluk">Bağlı reklam hesabı yok.</p> : (
            <ul className="divide-y divide-cizgi">
              {accounts.map((a) => (
                <li key={a.id} className="py-3 text-sm first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{a.name}</span>{a.source === "demo" && <Badge>Demo</Badge>}{a.lastSyncError && <Badge tone="bad">Veri alınamadı</Badge>}</div>
                  <p className="text-soluk">{PLATFORM_LABEL[a.platform]} · <span className="sayi break-all">{a.externalId}</span> · {a.currency}</p>
                  <p className="text-soluk">Son veri: {formatDate(a.lastSyncAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Son işlemler">
          {log.length === 0 ? <p className="text-sm text-soluk">Kayıt yok.</p> : (
            <ul className="divide-y divide-cizgi">
              {log.map((e) => (
                <li key={e.id} className="py-3 text-sm first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{actionLabel(e.action)}</span>{!e.success && <Badge tone="bad">Başarısız</Badge>}</div>
                  <p className="text-soluk">{formatDate(e.at)} · {e.by ?? "Sistem"}{e.target && e.target !== e.by && <> · <span className="break-words">{describe(e.action, e.target, e.details)}</span></>}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

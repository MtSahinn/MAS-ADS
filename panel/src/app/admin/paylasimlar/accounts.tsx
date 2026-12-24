import Link from "next/link";
import { Badge, buttonClass, Card, Notice } from "@/components/ui";
import { Select } from "@/components/ui/select";
import { missingEnv } from "@/lib/ads/registry";
import { formatStamp } from "@/lib/reports/format";
import { NETWORK_LABEL, NETWORKS } from "@/lib/social/networks";
import type { SocialAccountRow } from "@/lib/social/queries";
import { listRemoteSocial } from "@/lib/social/service";
import { ActionForm } from "../baglantilar/action-form";
import { addDemoSocial, linkSocial, syncSocialNow, unlinkSocial } from "./actions";

export type Customers = { id: string; name: string }[];
export type MetaConnection = { id: string; label: string; status: "ok" | "expired" | "error"; expiresAt: Date | null };

/** selected: sayfanın üstünde seçili müşteri; form onunla açılır. */
function CustomerSelect({ id, customers, selected }: { id: string; customers: Customers; selected: string | null }) {
  return (
    <div className="min-w-48">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">Müşteri</label>
      <Select id={id} name="customerId" label="Müşteri" required defaultValue={selected ?? (customers.length === 1 ? customers[0]!.id : undefined)} options={customers.map((c) => ({ value: c.id, label: c.name }))} className="w-full" />
    </div>
  );
}

function ConnectButton({ variant = "primary" }: { variant?: "primary" | "secondary" }) {
  const missing = missingEnv("meta");
  if (missing.length) return <p className="text-sm text-soluk">Bağlamak için şu ortam değişkenleri eksik: <span className="font-medium break-words text-murekkep">{missing.join(", ")}</span></p>;
  // API adresi: ön yükleme yapılmasın diye Link değil düz bağlantı.
  return <a href="/api/oauth/meta/start?amac=paylasim" className={buttonClass(variant)}>Paylaşımları bağla</a>;
}

/** missing: Meta'nın verilmediğini söylediği izinler; bilinmiyorsa boş. */
export function SetupSteps({ missing = [] }: { missing?: string[] }) {
  return (
    <div className="max-w-prose space-y-4 text-sm">
      <p>Reklam bağlantısı paylaşımları okuyamaz; bunun için ek izin gerekir. Bir kez yapmanız yeterli.</p>
      {missing.length > 0 && <p>Bu bağlantıda eksik olan izinler: <span className="font-medium break-words">{missing.join(", ")}</span></p>}
      <ol className="list-decimal space-y-3 pl-5">
        <li>
          <a href="https://developers.facebook.com/apps/" target="_blank" rel="noopener noreferrer" className="text-ana hover:underline">Meta uygulama panelinde<span className="sr-only"> (yeni sekme)</span></a> uygulamanızı açın ve şu iki kullanım alanını (use case) ekleyin:
          <ul className="mt-1.5 list-disc space-y-1 pl-5" lang="en"><li className="font-medium">Manage everything on your Page</li><li className="font-medium">Manage messaging &amp; content on Instagram</li></ul>
        </li>
        <li>
          Her kullanım alanında <span className="font-medium" lang="en">Customize → Permissions and features</span> bölümünü açın ve şu izinlerin yanındaki <span className="font-medium" lang="en">Add</span> düğmesine basın. Kendiliğinden eklenmezler:
          <ul className="mt-1.5 list-disc space-y-1 pl-5">
            <li><span lang="en">Page</span>: <span className="font-medium break-words">pages_read_engagement, pages_read_user_content, read_insights</span></li>
            <li>Instagram: <span className="font-medium break-words">instagram_basic, instagram_manage_insights</span></li>
          </ul>
        </li>
        <li>Aşağıdaki düğmeyle Facebook&apos;a girin, okunacak sayfaları ve Instagram hesaplarını seçip onaylayın.</li>
      </ol>
      <p className="text-soluk">Instagram hesabı işletme veya içerik üretici hesabı olmalı ve bir Facebook sayfasına bağlı olmalıdır. Facebook “Invalid Scopes” hatası verirse, hatada adı geçen izinler 2. adımda eklenmemiştir. Kendi hesabınız için işletme doğrulaması gerekmez, uygulama “yayınlanmamış” kalabilir.</p>
      <ConnectButton />
    </div>
  );
}

export async function RemoteAccounts({ credentialId, customers, linked, selected }: { credentialId: string; customers: Customers; linked: SocialAccountRow[]; selected: string | null }) {
  const { accounts, missing, setup, error } = await listRemoteSocial(credentialId);
  if (error) return <Notice tone="bad">{error}</Notice>;
  if (accounts.length === 0) return setup ? <SetupSteps missing={missing} /> : <p className="text-sm text-soluk">Bu bağlantıyla erişilebilen sayfa veya profil yok. Yeniden bağlanırken Facebook penceresinde sayfalarınızı seçtiğinizden emin olun.</p>;
  return (
    <>
      {setup && <div className="mb-5 border-b border-cizgi pb-5"><SetupSteps missing={missing} /></div>}
      <ul className="divide-y divide-cizgi">
        {accounts.map((a) => {
          const owner = linked.find((l) => l.source === "live" && l.network === a.network && l.externalId === a.externalId);
          return (
            <li key={`${a.network}-${a.externalId}`} className="flex flex-wrap items-end justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-medium break-words">{a.name}</p>
                <p className="text-sm text-soluk">{NETWORK_LABEL[a.network]}{owner && ` · ${owner.customerName} müşterisine bağlı`}</p>
              </div>
              {customers.length === 0 ? <p className="text-sm">Önce bir müşteri oluşturun.</p> : (
                <ActionForm action={linkSocial} submit={owner ? "Bu bağlantıyı kullan" : "Müşteriye ata"} pendingText="Bağlanıyor…" className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="credentialId" value={credentialId} />
                  <input type="hidden" name="network" value={a.network} />
                  <input type="hidden" name="externalId" value={a.externalId} />
                  {owner ? <input type="hidden" name="customerId" value={owner.customerId} /> : <CustomerSelect id={`musteri-${a.network}-${a.externalId}`} customers={customers} selected={selected} />}
                </ActionForm>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function LinkedAccounts({ accounts }: { accounts: SocialAccountRow[] }) {
  return (
    <Card title="Bağlı sayfa ve profiller">
      {accounts.length === 0 ? <p className="text-sm text-soluk">Henüz bağlı sayfa veya profil yok.</p> : (
        <ul className="divide-y divide-cizgi">
          {accounts.map((a) => (
            <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className="font-medium break-words">{a.name} {a.source === "demo" ? <Badge>Demo</Badge> : <Badge tone="good">Canlı</Badge>}</p>
                <p className="text-sm break-words text-soluk">{a.customerName} · {NETWORK_LABEL[a.network]}</p>
                <p className="text-sm text-soluk">{a.lastSyncAt ? `Son güncelleme: ${formatStamp(a.lastSyncAt)}` : "Henüz veri alınmadı"}</p>
                {a.lastSyncError && <p className="mt-1 text-sm text-hata">Son denemede sorun oldu: {a.lastSyncError}</p>}
              </div>
              <div className="flex flex-wrap items-start gap-2">
                <ActionForm action={syncSocialNow} submit="Paylaşımları güncelle" pendingText="Güncelleniyor…"><input type="hidden" name="id" value={a.id} /></ActionForm>
                <ActionForm action={unlinkSocial} submit="Kaldır" pendingText="Kaldırılıyor…" variant="ghost"
                  confirm={{ text: "Bu hesabın paneldeki paylaşımları ve sayıları silinir. Instagram veya Facebook'taki paylaşımlar etkilenmez.", yes: "Hesabı kaldır" }}>
                  <input type="hidden" name="id" value={a.id} />
                </ActionForm>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function Connections({ connections, customerId, showSetup }: { connections: MetaConnection[]; customerId: string | null; /** Henüz canlı hesap yoksa adımlar açık durur. */ showSetup: boolean }) {
  const now = new Date();
  return (
    <Card title="Meta bağlantıları" action={!showSetup && <ConnectButton variant="secondary" />}>
      {connections.length > 0 && (
        <ul className={`divide-y divide-cizgi ${showSetup ? "mb-5 border-b border-cizgi pb-2" : ""}`}>
          {connections.map((c) => {
            const expired = c.status === "expired" || (c.expiresAt !== null && c.expiresAt < now);
            return (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0">
                <p className="min-w-0 font-medium break-words">{c.label} {expired ? <Badge tone="bad">Süresi doldu</Badge> : c.status === "error" && <Badge tone="bad">Hatalı</Badge>}</p>
                <Link href={`/admin/paylasimlar?baglanti=${c.id}${customerId ? `&musteri=${customerId}` : ""}`} prefetch={false} className={buttonClass("secondary")}>Hesapları listele</Link>
              </li>
            );
          })}
        </ul>
      )}
      {showSetup && <SetupSteps />}
    </Card>
  );
}

export function DemoForm({ customers, selected }: { customers: Customers; selected: string | null }) {
  return (
    <Card title="Demo hesap ekle">
      <p className="mb-4 text-sm text-soluk">Gerçek hesap bağlamadan denemek için örnek paylaşımlar oluşturur.</p>
      {customers.length === 0 ? <p className="text-sm">Önce bir müşteri oluşturun.</p> : (
        <ActionForm action={addDemoSocial} submit="Demo hesap ekle" pendingText="Ekleniyor…" className="space-y-4">
          <CustomerSelect id="demo-musteri" customers={customers} selected={selected} />
          <div>
            <label htmlFor="demo-ag" className="mb-1.5 block text-sm font-medium">Ağ</label>
            <Select id="demo-ag" name="network" label="Ağ" defaultValue="instagram" options={NETWORKS.map((n) => ({ value: n, label: NETWORK_LABEL[n] }))} className="w-full" />
          </div>
        </ActionForm>
      )}
    </Card>
  );
}

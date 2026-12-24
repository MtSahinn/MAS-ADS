import type { Metadata } from "next";
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { Suspense } from "react";
import { Badge, buttonClass, Card, Notice, PageHeader } from "@/components/ui";
import { errorText } from "@/lib/ads/errors";
import { PLATFORM_LABEL, PLATFORMS } from "@/lib/ads/platforms";
import { adapterForCredential, missingEnv, noteCredentialResult } from "@/lib/ads/registry";
import { requireAdmin } from "@/lib/auth/session";
import { getDb, t } from "@/lib/db";
import type { RemoteAccount } from "@/lib/contracts";
import { LIVE_WRITES_ENABLED } from "@/lib/env";
import { Select } from "@/components/ui/select";
import { ActionForm } from "./action-form";
import { addDemoAccount, deleteConnection, linkAccount, syncNow, unlinkAccount } from "./actions";
import { TokenForm } from "./token-form";
import { isTokenPlatform } from "./token-platforms";

export const metadata: Metadata = { title: "Bağlantılar" };
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  ayar: "Bağlantı başlatılamadı: ortam ayarları eksik. Eksik değişkenler platform kartında yazıyor.",
  durum: "Bağlantı isteğinin süresi dolmuş veya daha önce kullanılmış. Yeniden deneyin.",
  iptal: "Platformda izin verilmedi; bağlantı kurulmadı.",
  takas: "Platform bağlantıyı onaylamadı. Uygulama kimliği, gizli anahtar ve yönlendirme adresini kontrol edip yeniden deneyin.",
};
const when = (d: Date | null) => (d ? d.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "medium", timeStyle: "short" }) : null);

type Customers = { id: string; name: string }[];
function CustomerSelect({ id, customers, value }: { id: string; customers: Customers; value?: string }) {
  return (
    <div className="min-w-48">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">Müşteri</label>
      <Select id={id} name="customerId" label="Müşteri" required defaultValue={value ?? (customers.length === 1 ? customers[0]!.id : undefined)} options={customers.map((c) => ({ value: c.id, label: c.name }))} className="w-full" />
    </div>
  );
}

export default async function ConnectionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const q = await searchParams;
  const db = await getDb();
  const [credentials, accounts, customers] = await Promise.all([
    // Şifreli içerik bilerek seçilmez.
    db.select({ id: t.platformCredentials.id, platform: t.platformCredentials.platform, label: t.platformCredentials.label, status: t.platformCredentials.status, expiresAt: t.platformCredentials.expiresAt })
      .from(t.platformCredentials).orderBy(asc(t.platformCredentials.createdAt)),
    db.select({ account: t.adAccounts, customer: t.customers.name }).from(t.adAccounts).innerJoin(t.customers, eq(t.customers.id, t.adAccounts.customerId)).orderBy(asc(t.customers.name), asc(t.adAccounts.name)),
    db.select({ id: t.customers.id, name: t.customers.name }).from(t.customers).orderBy(asc(t.customers.name)),
  ]);
  const error = typeof q.hata === "string" ? ERRORS[q.hata] : undefined;
  const open = credentials.find((c) => c.id === q.baglanti);
  const now = new Date();
  const tokenFor = isTokenPlatform(q.ekle) ? q.ekle : "linkedin";

  return (
    <div className="space-y-6">
      <div>
        <p className="mb-3 text-sm"><Link href="/admin/hesaplar" className="text-ana hover:underline"><span aria-hidden="true">← </span>Bağlı hesaplar</Link></p>
        <PageHeader title="Bağlantılar" description="Reklam platformlarını bağlayın ve hesapları müşterilere atayın." />
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      {q.tamam === "baglandi" && <Notice tone="good">Bağlantı kuruldu. Aşağıdan hesapları müşterilere atayabilirsiniz.</Notice>}
      {LIVE_WRITES_ENABLED()
        ? <Notice tone="warn"><strong>Canlı değişiklikler açık.</strong> Panelde yapılan durdurma, başlatma ve bütçe değişiklikleri gerçek reklam hesaplarına uygulanır.</Notice>
        : <Notice><strong>Canlı değişiklikler kilitli.</strong> Gerçek hesapların verileri çekilir ancak panelden hiçbir değişiklik gönderilmez. Açmak için sunucuda LIVE_WRITES_ENABLED=true ayarlayın.</Notice>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {PLATFORMS.map((p) => {
          const missing = missingEnv(p);
          const mine = credentials.filter((c) => c.platform === p);
          const bad = mine.some((c) => c.status !== "ok" || (c.expiresAt && c.expiresAt < now));
          return (
            <Card key={p} title={PLATFORM_LABEL[p]} action={mine.length === 0 ? <Badge>Bağlı değil</Badge> : bad ? <Badge tone="bad">Sorun var</Badge> : <Badge tone="good">Bağlı</Badge>}>
              {missing.length > 0 ? (
                <p className="text-sm text-soluk">Bağlamak için şu ortam değişkenleri eksik: <span className="font-medium break-words text-murekkep">{missing.join(", ")}</span></p>
              ) : p === "linkedin" || p === "ai" ? (
                <Link href={`/admin/baglantilar?ekle=${p}#token`} className={buttonClass(mine.length ? "secondary" : "primary")}>{mine.length ? "Yenisini ekle" : p === "ai" ? "Anahtarla bağla" : "Token ile bağla"}</Link>
              ) : (
                // API adresi: ön yükleme yapılmasın diye Link değil düz bağlantı.
                <a href={`/api/oauth/${p}/start`} className={buttonClass(mine.length ? "secondary" : "primary")}>{mine.length ? "Yeni bağlantı ekle" : "Bağlan"}</a>
              )}
              {p === "ai" && <p className="mt-3 text-sm text-soluk">ChatGPT reklamları. Google&apos;ın yapay zekâ yerleşimleri (AI Overviews, AI Max) burada değil, Google Ads tutarının içindedir.</p>}
              {p === "google" && !process.env.GOOGLE_LOGIN_CUSTOMER_ID && <p className="mt-3 text-sm text-soluk">Kendi hesabınız için bu yeterli. Hesaplarınız bir yönetici (MCC) hesabının altındaysa GOOGLE_LOGIN_CUSTOMER_ID de ayarlayın.</p>}
            </Card>
          );
        })}
      </div>

      <Card title="Kayıtlı bağlantılar">
        {credentials.length === 0 ? <p className="text-sm text-soluk">Henüz bağlantı yok.</p> : (
          <ul className="divide-y divide-cizgi">
            {credentials.map((c) => {
              const expired = c.status === "expired" || (c.expiresAt && c.expiresAt < now);
              return (
                <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium">{c.label} {expired ? <Badge tone="bad">Süresi doldu</Badge> : c.status === "error" ? <Badge tone="bad">Hatalı</Badge> : <Badge tone="good">Çalışıyor</Badge>}</p>
                    <p className="text-sm text-soluk">{PLATFORM_LABEL[c.platform]}{c.expiresAt && ` · ${when(c.expiresAt)} tarihine kadar geçerli`}</p>
                  </div>
                  <div className="flex flex-wrap items-start gap-2">
                    <Link href={`/admin/baglantilar?baglanti=${c.id}`} prefetch={false} className={buttonClass("secondary")}>Hesapları listele</Link>
                    <ActionForm action={deleteConnection} submit="Sil" pendingText="Siliniyor…" variant="ghost"
                      confirm={{ text: "Bu bağlantıyı kullanan reklam hesapları ve paylaşımlar yeniden bağlanana kadar güncellenmez. Geçmiş veriler kalır.", yes: "Bağlantıyı sil" }}>
                      <input type="hidden" name="id" value={c.id} />
                    </ActionForm>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {open && (
        <Card title={`${open.label}: erişilebilen hesaplar`}>
          <Suspense key={open.id} fallback={<p role="status" className="text-sm text-soluk">Hesaplar platformdan alınıyor…</p>}>
            <RemoteAccounts credentialId={open.id} customers={customers} linked={accounts.filter((a) => a.account.platform === open.platform && a.account.source === "live").map((a) => ({ externalId: a.account.externalId, customerId: a.account.customerId, customer: a.customer }))} />
          </Suspense>
        </Card>
      )}

      <Card title="Müşterilere bağlı hesaplar">
        {accounts.length === 0 ? <p className="text-sm text-soluk">Henüz bağlı hesap yok. Bir platform bağlayın veya aşağıdan demo hesap ekleyin.</p> : (
          <ul className="divide-y divide-cizgi">
            {accounts.map(({ account: a, customer }) => (
              <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-medium break-words">{a.name} {a.source === "demo" ? <Badge>Demo</Badge> : <Badge tone="good">Canlı</Badge>}</p>
                  <p className="text-sm break-words text-soluk">{customer} · {PLATFORM_LABEL[a.platform]} · {a.currency} · {a.externalId}</p>
                  <p className="text-sm text-soluk">{a.lastSyncAt ? `Son güncelleme: ${when(a.lastSyncAt)}` : "Henüz veri çekilmedi"}</p>
                  {a.lastSyncError && <p className="mt-1 text-sm text-hata">Son deneme başarısız: {a.lastSyncError}</p>}
                </div>
                <div className="flex flex-wrap items-start gap-2">
                  <ActionForm action={syncNow} submit="Verileri güncelle" pendingText="Güncelleniyor…"><input type="hidden" name="id" value={a.id} /></ActionForm>
                  <ActionForm action={unlinkAccount} submit="Kaldır" pendingText="Kaldırılıyor…" variant="ghost"
                    confirm={{ text: "Hesabın paneldeki kampanyaları ve tüm geçmiş verileri silinir. Reklam hesabının kendisi etkilenmez.", yes: "Hesabı kaldır" }}>
                    <input type="hidden" name="id" value={a.id} />
                  </ActionForm>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title="Demo hesap ekle">
          <p className="mb-4 text-sm text-soluk">Paneli gerçek hesap bağlamadan denemek için 120 günlük örnek veri oluşturur.</p>
          {customers.length === 0 ? <p className="text-sm">Önce bir müşteri oluşturun.</p> : (
            <ActionForm action={addDemoAccount} submit="Demo hesap ekle" pendingText="Ekleniyor…" className="space-y-4">
              <CustomerSelect id="demo-musteri" customers={customers} />
              <div>
                <label htmlFor="demo-platform" className="mb-1.5 block text-sm font-medium">Platform</label>
                <Select id="demo-platform" name="platform" label="Platform" defaultValue="google" options={PLATFORMS.map((p) => ({ value: p, label: PLATFORM_LABEL[p] }))} className="w-full" />
              </div>
              <div>
                <label htmlFor="demo-ulke" className="mb-1.5 block text-sm font-medium">Ülke</label>
                <Select id="demo-ulke" name="country" label="Ülke" defaultValue="NL" options={[{ value: "NL", label: "Hollanda (€)" }, { value: "TR", label: "Türkiye (₺)" }]} className="w-full" />
              </div>
            </ActionForm>
          )}
        </Card>
        <Card title="Token veya anahtarla bağla">
          <div id="token" className="scroll-mt-4"><TokenForm key={tokenFor} initial={tokenFor} /></div>
        </Card>
      </div>
    </div>
  );
}

async function RemoteAccounts({ credentialId, customers, linked }: { credentialId: string; customers: Customers; linked: { externalId: string; customerId: string; customer: string }[] }) {
  let remote: RemoteAccount[];
  try {
    remote = await (await adapterForCredential(credentialId)).listAccounts();
    await noteCredentialResult(credentialId, null);
  } catch (e) {
    await noteCredentialResult(credentialId, e);
    return <Notice tone="bad">{errorText(e)}</Notice>;
  }
  if (remote.length === 0) return <p className="text-sm text-soluk">Bu bağlantıyla erişilebilen reklam hesabı yok.</p>;
  return (
    <ul className="divide-y divide-cizgi">
      {remote.map((a) => {
        const owner = linked.find((l) => l.externalId === a.externalId);
        return (
          <li key={a.externalId} className="flex flex-wrap items-end justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="font-medium break-words">{a.name}</p>
              <p className="text-sm text-soluk">{a.externalId} · {a.currency || "para birimi bilinmiyor"}{owner && ` · ${owner.customer} müşterisine bağlı`}</p>
            </div>
            <ActionForm action={linkAccount} submit={owner ? "Bu bağlantıyı kullan" : "Müşteriye ata"} pendingText="Bağlanıyor…" className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="credentialId" value={credentialId} />
              <input type="hidden" name="externalId" value={a.externalId} />
              {owner ? <input type="hidden" name="customerId" value={owner.customerId} /> : <CustomerSelect id={`musteri-${a.externalId}`} customers={customers} />}
            </ActionForm>
          </li>
        );
      })}
    </ul>
  );
}

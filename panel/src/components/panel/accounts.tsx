import type { ReactNode } from "react";
import { Badge, Notice } from "@/components/ui";
import { PLATFORM_COLOR, PLATFORM_LABEL } from "@/lib/ads/platforms";
import type { ActionResult } from "@/lib/contracts";
import type { LinkedAccounts, LinkedAdAccount, LinkedSocialAccount, PlatformState } from "@/lib/reports/accounts";
import { formatMicros, formatStamp } from "@/lib/reports/format";
import type { AccountStatus } from "@/lib/reports/types";
import { NETWORK_LABEL } from "@/lib/social/networks";
import { SyncButton } from "./sync-button";

/** Eşitleme hatası varsa sayfanın üstünde gösterilir. Teknik ayrıntı yalnızca yöneticide doludur. */
export function SyncNotices({ accounts, isAdmin }: { accounts: AccountStatus[]; isAdmin: boolean }) {
  const failed = accounts.filter((a) => a.syncFailed);
  if (failed.length === 0) return null;
  return (
    <div className="mb-5">
      <Notice tone="bad">
        <p className="font-medium">Bazı hesapların son veri güncellemesi başarısız oldu. Aşağıdaki sayılar eksik olabilir.</p>
        <ul className="mt-1 space-y-1.5">
          {failed.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <span className="min-w-0 break-words">{PLATFORM_LABEL[a.platform]} · {a.name}: {a.lastSyncAt ? `son başarılı güncelleme ${formatStamp(a.lastSyncAt)}` : "henüz veri alınamadı"}{a.syncError && <span className="block text-xs">Hata: {a.syncError}</span>}</span>
              {isAdmin && <SyncButton accountId={a.id} name={a.name} />}
            </li>
          ))}
        </ul>
      </Notice>
    </div>
  );
}

/** Beş platformun durumu tek satırda: hangisi eksik, bir bakışta görülür. */
export function PlatformRow({ states }: { states: PlatformState[] }) {
  return (
    <ul aria-label="Reklam platformları" className="mb-6 grid grid-cols-2 gap-x-6 gap-y-3 rounded-[var(--radius-kart)] bg-yuzey px-5 py-4 text-sm sm:grid-cols-3 lg:grid-cols-5">
      {states.map((s) => (
        <li key={s.platform}>
          <p className="flex items-center gap-2 font-medium"><span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: s.accounts > 0 ? PLATFORM_COLOR[s.platform] : "var(--color-cizgi)" }} />{PLATFORM_LABEL[s.platform]}</p>
          <p className="mt-0.5 pl-4 text-soluk">{s.accounts > 0 ? `${s.accounts} hesap` : s.ready ? "Hesap atanmadı" : "Bağlı değil"}</p>
        </li>
      ))}
    </ul>
  );
}

function State({ a }: { a: LinkedAdAccount | LinkedSocialAccount }) {
  return (
    <>
      {a.source === "demo" && <Badge>Demo</Badge>}
      {/* Paylaşım hesabında kayıtlı neden, "paylaşımlar geldi ama sayıların bir kısmı eksik" uyarısı da olabilir. */}
      {a.failed ? <Badge tone="bad">{"network" in a ? "Sorun var" : "Güncellenemedi"}</Badge> : !a.lastSyncAt ? <Badge>Veri bekleniyor</Badge> : a.source === "live" && <Badge tone="good">Çalışıyor</Badge>}
    </>
  );
}

function Row({ a, detail, spend, action }: { a: LinkedAdAccount | LinkedSocialAccount; detail: string; spend?: ReactNode; action?: ReactNode }) {
  return (
    <li className="grid items-center gap-x-6 gap-y-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="min-w-0 font-medium break-words">{a.name}</span><State a={a} /></p>
        <p className="mt-0.5 text-soluk">{detail} · {a.lastSyncAt ? `Son güncelleme: ${formatStamp(a.lastSyncAt)}` : "Henüz veri çekilmedi"}</p>
        {a.reason && <p className="mt-0.5 break-words text-hata">{a.reason}</p>}
      </div>
      <div className="sm:min-w-32 sm:text-right">{spend}</div>
      {action && <div>{action}</div>}
    </li>
  );
}

/** Reklam ve paylaşım hesapları. syncSocial yalnızca yönetici sayfasında verilir; düğmeler de onunla görünür. */
export function AccountList({ ads, social, syncSocial }: LinkedAccounts & { syncSocial?: (id: string) => Promise<ActionResult> }) {
  return (
    <ul className="divide-y divide-cizgi text-sm">
      {ads.map((a) => (
        <Row key={a.id} a={a} detail={`${PLATFORM_LABEL[a.platform]} · ${a.currency}`}
          spend={<><span className="sayi font-medium">{formatMicros(a.spendMicros, a.currency)}</span><span className="ml-1.5 text-xs text-soluk sm:ml-0 sm:block">son 30 gün harcama</span></>}
          action={syncSocial && <SyncButton accountId={a.id} name={a.name} />} />
      ))}
      {social.map((a) => (
        <Row key={a.id} a={a} detail={`${NETWORK_LABEL[a.network]} paylaşımları`} action={syncSocial && <SyncButton accountId={a.id} name={a.name} action={syncSocial} />} />
      ))}
    </ul>
  );
}

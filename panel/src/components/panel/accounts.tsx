import { Badge, Notice } from "@/components/ui";
import { PLATFORM_LABEL } from "@/lib/ads/platforms";
import { formatStamp } from "@/lib/reports/format";
import type { AccountStatus } from "@/lib/reports/types";
import { SyncButton } from "./sync-button";

/** Eşitleme hatası varsa sayfanın üstünde gösterilir. Teknik ayrıntı yalnızca yöneticide doludur. */
export function SyncNotices({ accounts }: { accounts: AccountStatus[] }) {
  const failed = accounts.filter((a) => a.syncFailed);
  if (failed.length === 0) return null;
  return (
    <div className="mb-5">
      <Notice tone="bad">
        <p className="font-medium">Bazı hesapların son veri güncellemesi başarısız oldu. Aşağıdaki sayılar eksik olabilir.</p>
        <ul className="mt-1 space-y-0.5">
          {failed.map((a) => <li key={a.id} className="break-words">{PLATFORM_LABEL[a.platform]} · {a.name}: {a.lastSyncAt ? `son başarılı güncelleme ${formatStamp(a.lastSyncAt)}` : "henüz veri alınamadı"}{a.syncError && <span className="block text-xs">Hata: {a.syncError}</span>}</li>)}
        </ul>
      </Notice>
    </div>
  );
}

export function AccountList({ accounts, isAdmin }: { accounts: AccountStatus[]; isAdmin: boolean }) {
  return (
    <ul className="divide-y divide-cizgi text-sm">
      {accounts.map((a) => (
        <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2"><span className="font-medium break-words">{a.name}</span>{a.source === "demo" && <Badge>Demo</Badge>}{a.syncFailed && <Badge tone="bad">Güncellenemedi</Badge>}</p>
            <p className="text-soluk">{PLATFORM_LABEL[a.platform]} · {a.currency} · {a.lastSyncAt ? `Son güncelleme: ${formatStamp(a.lastSyncAt)}` : "Henüz eşitlenmedi"}</p>
          </div>
          {isAdmin && <SyncButton accountId={a.id} name={a.name} />}
        </li>
      ))}
    </ul>
  );
}

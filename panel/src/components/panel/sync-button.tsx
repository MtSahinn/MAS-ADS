"use client";
import { unstable_rethrow } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { syncAccountAction } from "@/app/panel/actions";
import { Button } from "@/components/ui";
import type { ActionResult } from "@/lib/contracts";

/** action verilmezse reklam hesabı güncellenir; paylaşım hesapları kendi işlemini verir. */
export function SyncButton({ accountId, name, action = syncAccountAction }: { accountId: string; name: string; action?: (id: string) => Promise<ActionResult> }) {
  const [pending, start] = useTransition();
  return (
      <Button variant="secondary" disabled={pending} aria-label={`${name}: verileri güncelle`} onClick={() => start(async () => {
        try { const r = await action(accountId); if (r.ok) toast.success(`${name}: veriler güncellendi.`); else toast.error(r.error, { duration: 12_000 }); }
        catch (e) { unstable_rethrow(e); toast.error("Sunucuya ulaşılamadı."); }
      })}>{pending ? "Güncelleniyor…" : "Verileri güncelle"}</Button>
  );
}

"use client";
import { unstable_rethrow } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { syncAccountAction } from "@/app/panel/actions";
import { Button } from "@/components/ui";

export function SyncButton({ accountId, name }: { accountId: string; name: string }) {
  const [pending, start] = useTransition();
  return (
      <Button variant="secondary" disabled={pending} aria-label={`${name}: verileri güncelle`} onClick={() => start(async () => {
        try { const r = await syncAccountAction(accountId); if (r.ok) toast.success(`${name}: veriler güncellendi.`); else toast.error(r.error, { duration: 12_000 }); }
        catch (e) { unstable_rethrow(e); toast.error("Sunucuya ulaşılamadı."); }
      })}>{pending ? "Güncelleniyor…" : "Verileri güncelle"}</Button>
  );
}

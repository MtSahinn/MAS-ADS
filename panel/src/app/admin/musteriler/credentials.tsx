"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui";

/** Geçici şifre yalnızca bu yanıtta vardır; sayfa yenilenince geri getirilemez. */
export function Credentials({ loginId, password }: { loginId: string; password: string }) {
  const [message, setMessage] = useState("");
  const ref = useRef<HTMLElement>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setMessage("Kopyalandı.");
    } catch {
      if (ref.current) window.getSelection()?.selectAllChildren(ref.current);
      setMessage("Otomatik kopyalanamadı. Seçili şifreyi elle kopyalayın.");
    }
  }
  return (
    <div className="rounded-md bg-zemin p-4">
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-soluk">Giriş ID</dt><dd className="mt-0.5 font-mono text-base">{loginId}</dd></div>
        <div><dt className="text-soluk">Geçici şifre</dt><dd ref={ref} className="mt-0.5 font-mono text-base break-all select-all">{password}</dd></div>
      </dl>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button type="button" variant="secondary" onClick={copy}>Şifreyi kopyala</Button>
        <span role="status" className="text-sm text-soluk">{message}</span>
      </div>
      <p className="mt-3 text-sm text-soluk">Bu şifre bir daha gösterilmez. Müşteri ilk girişte kendi şifresini belirler.</p>
    </div>
  );
}

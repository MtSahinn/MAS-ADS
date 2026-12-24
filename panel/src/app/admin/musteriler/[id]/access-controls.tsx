"use client";
import { useActionState, useState } from "react";
import { Button, Notice } from "@/components/ui";
import { resetPasswordAction, sendResetMailAction, setActiveAction, type SimpleState } from "../actions";
import { Credentials } from "../credentials";

type Props = {
  action: (state: SimpleState) => Promise<SimpleState>;
  title: string; description: string; button: string; pendingLabel: string; confirm?: string; disabled?: boolean;
};
function Row({ action, title, description, button, pendingLabel, confirm, disabled }: Props) {
  const [state, run, pending] = useActionState<SimpleState>(action, {});
  const [asking, setAsking] = useState(false);
  return (
    <form action={() => { setAsking(false); run(); }} className="space-y-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-56"><p className="text-sm font-medium">{title}</p><p className="text-sm text-soluk">{description}</p></div>
        {!asking && <Button type={confirm ? "button" : "submit"} variant="secondary" disabled={pending || disabled} onClick={confirm ? () => setAsking(true) : undefined}>{pending ? pendingLabel : button}</Button>}
      </div>
      {asking && (
        <div role="group" aria-label="Onay" className="flex flex-wrap items-center gap-2 rounded-md bg-yuzey-2 p-3">
          <p className="min-w-0 flex-1 basis-64 text-sm">{confirm}</p>
          <Button type="button" variant="secondary" autoFocus onClick={() => setAsking(false)}>Vazgeç</Button>
          <Button type="submit" variant="danger">{button}</Button>
        </div>
      )}
      {!pending && state.error && <Notice tone="bad">{state.error}</Notice>}
      {!pending && state.done && <Notice tone="good">{state.done}</Notice>}
      {!pending && state.credentials && <Credentials {...state.credentials} />}
    </form>
  );
}

export function AccessControls({ customerId, active, hasLogin }: { customerId: string; active: boolean; hasLogin: boolean }) {
  return (
    <div className="divide-y divide-cizgi">
      <Row action={sendResetMailAction.bind(null, customerId)} disabled={!active || !hasLogin} title="Sıfırlama e-postası" description="Müşteri 30 dakika geçerli bağlantıyla kendi şifresini belirler." button="E-posta gönder" pendingLabel="Gönderiliyor…" />
      <Row action={resetPasswordAction.bind(null, customerId)} disabled={!hasLogin} confirm="Mevcut şifre geçersiz olacak ve müşterinin oturumları kapanacak. Devam edilsin mi?" title="Geçici şifre" description="Yeni şifre bir kez gösterilir; mevcut şifre ve oturumlar geçersiz olur." button="Geçici şifre üret" pendingLabel="Üretiliyor…" />
      <Row
        action={setActiveAction.bind(null, customerId, !active)}
        confirm={active ? "Müşteri panele giremeyecek ve açık oturumları kapanacak. Devam edilsin mi?" : undefined}
        title={active ? "Pasife al" : "Etkinleştir"} description={active ? "Müşteri giriş yapamaz. Veriler silinmez." : "Müşteri yeniden giriş yapabilir."}
        button={active ? "Pasife al" : "Etkinleştir"} pendingLabel="Kaydediliyor…"
      />
    </div>
  );
}

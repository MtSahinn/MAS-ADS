"use client";
import { useActionState } from "react";
import { Button, Field, Notice } from "@/components/ui";
import { requestResetAction, type RequestState } from "./actions";

export function RequestForm() {
  const [state, action, pending] = useActionState<RequestState, FormData>(requestResetAction, {});
  if (state.sent) {
    return (
      <div className="space-y-3">
        <Notice tone="good">Bilgiler bir hesapla eşleşiyorsa şifre sıfırlama bağlantısı kayıtlı e-posta adresine gönderilecek.</Notice>
        <p className="text-sm text-soluk">Bağlantı 30 dakika geçerlidir. Birkaç dakika içinde gelmezse istenmeyen posta klasörüne bakın; orada da yoksa hesap yöneticinize yazın.</p>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4">
      {state.error && <Notice tone="bad">{state.error}</Notice>}
      <Field id="identifier" name="identifier" label="Giriş ID veya e-posta" required minLength={3} maxLength={254} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      <Button type="submit" disabled={pending} className="w-full">{pending ? "Gönderiliyor…" : "Sıfırlama bağlantısı gönder"}</Button>
    </form>
  );
}

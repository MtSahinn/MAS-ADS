"use client";
import { useActionState } from "react";
import { Button, Field, Notice } from "@/components/ui";
import { changePasswordAction, type ChangeState } from "./actions";

export function ChangeForm({ loginId, forced }: { loginId: string; forced: boolean }) {
  const [state, action, pending] = useActionState<ChangeState, FormData>(changePasswordAction, {});
  return (
    <form action={action} className="space-y-4">
      {state.error && <Notice tone="bad">{state.error}</Notice>}
      <input type="text" name="username" value={loginId} readOnly autoComplete="username" hidden />
      <Field id="current" name="current" type="password" label={forced ? "Geçici şifre" : "Mevcut şifre"} required autoComplete="current-password" />
      <Field id="password" name="password" type="password" label="Yeni şifre" hint="En az 10 karakter." required minLength={10} maxLength={200} autoComplete="new-password" />
      <Field id="repeat" name="repeat" type="password" label="Yeni şifre (tekrar)" required minLength={10} maxLength={200} autoComplete="new-password" />
      <Button type="submit" disabled={pending} className="w-full">{pending ? "Kaydediliyor…" : "Şifreyi değiştir"}</Button>
    </form>
  );
}

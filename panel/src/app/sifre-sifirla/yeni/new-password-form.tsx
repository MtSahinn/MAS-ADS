"use client";
import Link from "next/link";
import { useActionState } from "react";
import { Button, Field, Notice, buttonClass } from "@/components/ui";
import { setNewPasswordAction, type NewPasswordState } from "../actions";

export function NewPasswordForm({ token, loginId }: { token: string; loginId: string }) {
  const [state, action, pending] = useActionState<NewPasswordState, FormData>(setNewPasswordAction, {});
  if (state.linkInvalid) {
    return <div className="space-y-4"><Notice tone="bad">{state.error}</Notice><Link href="/sifre-sifirla" className={buttonClass()}>Yeni bağlantı iste</Link></div>;
  }
  return (
    <form action={action} className="space-y-4">
      {state.error && <Notice tone="bad">{state.error}</Notice>}
      <input type="hidden" name="token" value={token} />
      <Field id="loginId" label="Giriş ID" value={loginId} readOnly autoComplete="username" />
      <Field id="password" name="password" type="password" label="Yeni şifre" hint="En az 10 karakter." required minLength={10} maxLength={200} autoComplete="new-password" />
      <Field id="repeat" name="repeat" type="password" label="Yeni şifre (tekrar)" required minLength={10} maxLength={200} autoComplete="new-password" />
      <Button type="submit" disabled={pending} className="w-full">{pending ? "Kaydediliyor…" : "Şifreyi kaydet"}</Button>
    </form>
  );
}

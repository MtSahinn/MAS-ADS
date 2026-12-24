"use client";
import { useActionState } from "react";
import { Button, Field, Notice } from "@/components/ui";
import { loginAction, type LoginState } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, {});
  return (
    <form action={action} className="space-y-4">
      {state.error && <Notice tone="bad">{state.error}</Notice>}
      <Field id="loginId" name="loginId" label="Giriş ID" defaultValue={state.loginId} required maxLength={100} autoComplete="username" autoCapitalize="characters" autoCorrect="off" spellCheck={false} />
      <Field id="password" name="password" type="password" label="Şifre" required autoComplete="current-password" />
      <Button type="submit" disabled={pending} className="w-full">{pending ? "Giriş yapılıyor…" : "Giriş yap"}</Button>
    </form>
  );
}

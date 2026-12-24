"use server";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { notifyPasswordChanged, changePassword } from "@/lib/auth/reset";
import { createSession, requireUserForPasswordChange } from "@/lib/auth/session";

export type ChangeState = { error?: string };
const schema = z.object({ current: z.string().min(1).max(1000), password: z.string().max(1000), repeat: z.string().max(1000) });

export async function changePasswordAction(_prev: ChangeState, form: FormData): Promise<ChangeState> {
  const user = await requireUserForPasswordChange();
  const parsed = schema.safeParse({ current: form.get("current"), password: form.get("password"), repeat: form.get("repeat") });
  if (!parsed.success) return { error: "Bütün alanları doldurun." };
  const { current, password, repeat } = parsed.data;
  if (password !== repeat) return { error: "Yeni şifreler aynı değil." };
  const result = await changePassword(user.id, current, password);
  if (!result.ok) return { error: result.error };
  if (!(await createSession(user.id, result.user.passwordHash))) redirect("/giris");
  after(() => notifyPasswordChanged(result.user));
  redirect("/sifre-degistir?durum=tamam");
}

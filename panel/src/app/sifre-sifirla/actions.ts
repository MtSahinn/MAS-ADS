"use server";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { hitRateLimit } from "@/lib/auth/rate-limit";
import { rememberDevice, requestIp } from "@/lib/auth/request";
import { RESET_RULES, logMailError, notifyPasswordChanged, requestPasswordReset, resetPasswordWithToken } from "@/lib/auth/reset";

export type RequestState = { sent?: boolean; error?: string };

export async function requestResetAction(_prev: RequestState, form: FormData): Promise<RequestState> {
  const parsed = z.string().trim().min(3).max(254).safeParse(form.get("identifier"));
  if (!parsed.success) return { error: "Giriş ID veya e-posta adresinizi yazın." };
  const ip = await requestIp();
  // Bütün iş yanıttan sonra yapılır: yanıtın içeriği ve süresi hesabın var olup olmadığını göstermez.
  after(() => requestPasswordReset(parsed.data, ip).catch(logMailError));
  return { sent: true };
}

export type NewPasswordState = { error?: string; linkInvalid?: boolean };
const newPassword = z.object({ token: z.string().min(1).max(100), password: z.string().max(1000), repeat: z.string().max(1000) });

export async function setNewPasswordAction(_prev: NewPasswordState, form: FormData): Promise<NewPasswordState> {
  const parsed = newPassword.safeParse({ token: form.get("token"), password: form.get("password"), repeat: form.get("repeat") });
  if (!parsed.success) return { error: "Form eksik veya geçersiz." };
  const { token, password, repeat } = parsed.data;
  if (password !== repeat) return { error: "Şifreler aynı değil." };
  const ip = await requestIp();
  if (ip && !(await hitRateLimit("yeni-sifre-ip", ip, RESET_RULES.consumeIp)).allowed) return { error: "Çok fazla deneme yapıldı. 15 dakika sonra tekrar deneyin." };
  const result = await resetPasswordWithToken(token, password);
  if (!result.ok) return { error: result.error, linkInvalid: result.linkInvalid };
  // Mail kutusuna erişimi kanıtlandı: ID'ye yapılan deneme saldırısı bu tarayıcıyı kilitlemesin.
  await rememberDevice(result.user.loginId);
  after(() => notifyPasswordChanged(result.user));
  redirect("/giris?durum=sifre-yenilendi");
}

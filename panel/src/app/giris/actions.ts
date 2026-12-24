"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { deviceCookieName } from "@/lib/auth/device";
import { authenticate } from "@/lib/auth/login";
import { normalizeLoginId } from "@/lib/auth/login-id";
import { rememberDevice, requestIp } from "@/lib/auth/request";
import { createSession, homePath } from "@/lib/auth/session";

export type LoginState = { error?: string; loginId?: string };
const schema = z.object({ loginId: z.string().min(1).max(100), password: z.string().min(1).max(1000) });

export async function loginAction(_prev: LoginState, form: FormData): Promise<LoginState> {
  const parsed = schema.safeParse({ loginId: form.get("loginId"), password: form.get("password") });
  if (!parsed.success) return { error: "Giriş ID ve şifrenizi yazın.", loginId: String(form.get("loginId") ?? "").slice(0, 100) };
  const { loginId, password } = parsed.data;
  const deviceValue = (await cookies()).get(deviceCookieName(normalizeLoginId(loginId)))?.value;
  const result = await authenticate({ loginId, password, ip: await requestIp(), deviceValue });
  const entry = result.auditEntry;
  if (entry) after(() => audit(entry));
  if (!result.ok) {
    return {
      loginId,
      error: result.reason === "limited"
        ? "Çok fazla deneme yapıldı. 15 dakika sonra tekrar deneyin veya şifrenizi sıfırlayın."
        : "Giriş ID veya şifre hatalı.",
    };
  }
  if (!(await createSession(result.user.id, result.user.passwordHash))) return { loginId, error: "Şifreniz az önce değişti. Yeni şifrenizle giriş yapın." };
  await rememberDevice(result.user.loginId);
  redirect(result.user.mustChangePassword ? "/sifre-degistir" : homePath(result.user));
}

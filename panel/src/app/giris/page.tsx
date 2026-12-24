import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Notice } from "@/components/ui";
import { getSession, homePath } from "@/lib/auth/session";
import { AuthShell, linkClass } from "./auth-shell";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Giriş" };

export default async function Page({ searchParams }: { searchParams: Promise<{ durum?: string | string[] }> }) {
  const user = await getSession();
  if (user) redirect(homePath(user));
  const { durum } = await searchParams;
  return (
    <AuthShell title="Giriş yap" description="Size verilen giriş ID ve şifreyi kullanın." footer={<Link href="/sifre-sifirla" className={linkClass}>Şifremi unuttum</Link>}>
      {durum === "sifre-yenilendi" && <div className="mb-4"><Notice tone="good">Şifreniz değiştirildi. Yeni şifrenizle giriş yapın.</Notice></div>}
      <LoginForm />
    </AuthShell>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell, linkClass } from "@/app/giris/auth-shell";
import { Notice, buttonClass } from "@/components/ui";
import { findResetUser } from "@/lib/auth/reset";
import { NewPasswordForm } from "./new-password-form";

// Adresteki token başka sitelere Referer ile gitmesin.
export const metadata: Metadata = { title: "Yeni şifre", referrer: "same-origin" };

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  const value = typeof token === "string" ? token : "";
  // Yalnızca denetlenir; token form gönderilince tükenir.
  const user = await findResetUser(value);
  return (
    <AuthShell title="Yeni şifre belirle" footer={<Link href="/giris" className={linkClass}>Girişe dön</Link>}>
      {user ? <NewPasswordForm token={value} loginId={user.loginId} /> : (
        <div className="space-y-4">
          <Notice tone="bad">Bağlantı geçersiz, kullanılmış veya süresi dolmuş.</Notice>
          <Link href="/sifre-sifirla" className={buttonClass()}>Yeni bağlantı iste</Link>
        </div>
      )}
    </AuthShell>
  );
}

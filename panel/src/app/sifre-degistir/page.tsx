import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell, linkClass } from "@/app/giris/auth-shell";
import { Notice, buttonClass } from "@/components/ui";
import { logoutAction } from "@/lib/auth/actions";
import { homePath, requireUserForPasswordChange } from "@/lib/auth/session";
import { ChangeForm } from "./change-form";

export const metadata: Metadata = { title: "Şifre değiştir" };

export default async function Page({ searchParams }: { searchParams: Promise<{ durum?: string | string[] }> }) {
  const user = await requireUserForPasswordChange();
  const forced = user.mustChangePassword;
  if ((await searchParams).durum === "tamam" && !forced) {
    return (
      <AuthShell title="Şifre değiştirildi">
        <div className="space-y-4">
          <Notice tone="good">Yeni şifreniz geçerli. Diğer cihazlardaki oturumlar kapatıldı.</Notice>
          <Link href={homePath(user)} className={buttonClass()}>Panele geç</Link>
        </div>
      </AuthShell>
    );
  }
  return (
    <AuthShell
      title={forced ? "Kendi şifrenizi belirleyin" : "Şifre değiştir"}
      description={forced ? "Geçici şifreyle giriş yaptınız. Devam etmek için yeni bir şifre belirleyin." : "Diğer cihazlardaki oturumlar kapatılır."}
      footer={forced
        ? <form action={logoutAction}><button type="submit" className={linkClass}>Çıkış yap</button></form>
        : <Link href={homePath(user)} className={linkClass}>Panele dön</Link>}
    >
      <ChangeForm loginId={user.loginId} forced={forced} />
    </AuthShell>
  );
}

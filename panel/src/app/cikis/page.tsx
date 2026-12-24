import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell, linkClass } from "@/app/giris/auth-shell";
import { Button } from "@/components/ui";
import { logoutAction } from "@/lib/auth/actions";
import { homePath, requireUserForPasswordChange } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Çıkış" };

/** Sayfayı açmak oturumu kapatmaz; yalnızca form gönderimi kapatır. */
export default async function Page() {
  const user = await requireUserForPasswordChange();
  return (
    <AuthShell title="Oturumu kapat" description={`${user.loginId} olarak giriş yaptınız.`} footer={<Link href={homePath(user)} className={linkClass}>Panele dön</Link>}>
      <form action={logoutAction}><Button type="submit" className="w-full">Çıkış yap</Button></form>
    </AuthShell>
  );
}

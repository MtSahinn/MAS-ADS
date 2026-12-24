import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell, linkClass } from "@/app/giris/auth-shell";
import { RequestForm } from "./request-form";

export const metadata: Metadata = { title: "Şifre sıfırlama" };

export default function Page() {
  return (
    <AuthShell title="Şifre sıfırlama" description="Kayıtlı e-posta adresinize yeni şifre belirleme bağlantısı göndeririz." footer={<Link href="/giris" className={linkClass}>Girişe dön</Link>}>
      <RequestForm />
    </AuthShell>
  );
}

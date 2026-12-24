import Image from "next/image";
import type { ReactNode } from "react";

/** Giriş, şifre sıfırlama, şifre değiştirme ve çıkış sayfalarının ortak düzeni. */
export function AuthShell({ title, description, children, footer }: { title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-10">
      <Image src="/logo.png" alt="Digitalization Solutions" width={195} height={44} priority className="mb-10 h-11 w-auto self-start" />
      <div>
        <h1 className="text-3xl font-semibold">{title}</h1>
        {description && <p className="mt-1 text-sm text-soluk">{description}</p>}
        <div className="mt-6">{children}</div>
      </div>
      {footer && <div className="mt-4 text-sm">{footer}</div>}
    </main>
  );
}
export const linkClass = "inline-flex min-h-10 items-center font-medium text-ana underline-offset-4 hover:underline";

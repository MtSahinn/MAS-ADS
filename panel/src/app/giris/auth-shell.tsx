import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/panel/theme-toggle";
import { Logo } from "@/components/ui/logo";

/** Giriş, şifre sıfırlama, şifre değiştirme ve çıkış sayfalarının ortak düzeni. */
export function AuthShell({ title, description, children, footer }: { title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-10">
      <div className="mb-10 flex items-center justify-between gap-4"><Logo className="h-11" /><ThemeToggle /></div>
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

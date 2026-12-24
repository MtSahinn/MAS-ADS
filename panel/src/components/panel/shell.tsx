import Link from "next/link";
import type { ReactNode } from "react";
import { logoutAction } from "@/lib/auth/actions";
import { APP_NAME } from "@/lib/env";
import { Logo } from "@/components/ui/logo";
import { NavLinks, type NavItem } from "./nav-links";
import { ThemeToggle } from "./theme-toggle";

export function AppShell({ home, userName, nav, tools, children }: { home: string; userName: string; nav?: NavItem[]; /** Her sayfada geçerli seçim; telefonda kendi satırında durur. */ tools?: ReactNode; children: ReactNode }) {
  const quiet = "inline-flex min-h-10 items-center rounded-md px-2 sm:px-3 text-sm whitespace-nowrap text-soluk transition-colors duration-150 hover:text-murekkep";
  return (
    <>
      <a href="#icerik" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded-md focus:bg-yuzey-2 focus:px-4 focus:py-2">İçeriğe geç</a>
      <header className="ust-cubuk border-b border-cizgi">
        <div className="mx-auto flex max-w-[1480px] flex-wrap items-center gap-x-2 px-4 sm:gap-x-6 sm:px-6">
          <Link href={home} className="flex min-h-16 items-center" aria-label={`${APP_NAME}, ana sayfa`}>
            <Logo className="h-8 sm:h-9" />
          </Link>
          {nav && <div className="order-last w-full min-w-0 xl:order-none xl:w-auto xl:self-end"><NavLinks items={nav} /></div>}
          {tools && <div className="order-2 w-full pb-1 sm:order-none sm:ml-auto sm:w-auto sm:pb-0">{tools}</div>}
          <div className={`flex items-center ${tools ? "ml-auto sm:ml-0" : "ml-auto"}`}>
            <span className="mr-1 hidden max-w-48 truncate text-sm 2xl:block">{userName}</span>
            <ThemeToggle />
            <Link href="/sifre-degistir" className={quiet}>Şifre değiştir</Link>
            <form action={logoutAction}><button type="submit" className={quiet}>Çıkış</button></form>
          </div>
        </div>
      </header>
      <main id="icerik" tabIndex={-1} className="mx-auto max-w-[1480px] px-4 py-6 outline-none sm:px-6 sm:py-8">{children}</main>
    </>
  );
}

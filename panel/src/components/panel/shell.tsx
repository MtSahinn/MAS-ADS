import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { logoutAction } from "@/lib/auth/actions";
import { APP_NAME } from "@/lib/env";
import { NavLinks, type NavItem } from "./nav-links";

export function AppShell({ home, userName, nav, children }: { home: string; userName: string; nav?: NavItem[]; children: ReactNode }) {
  const quiet = "inline-flex min-h-10 items-center rounded-md px-3 text-sm whitespace-nowrap text-soluk transition-colors duration-150 hover:text-murekkep";
  return (
    <>
      <a href="#icerik" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded-md focus:bg-yuzey-2 focus:px-4 focus:py-2">İçeriğe geç</a>
      <header className="border-b border-cizgi">
        <div className="mx-auto flex max-w-[1480px] flex-wrap items-center gap-x-8 px-4 sm:px-6">
          <Link href={home} className="flex min-h-16 items-center" aria-label={`${APP_NAME}, ana sayfa`}>
            <Image src="/logo.png" alt="Digitalization Solutions" width={195} height={44} priority className="h-8 w-auto sm:h-9" />
          </Link>
          {nav && <div className="order-last w-full min-w-0 md:order-none md:w-auto md:self-end"><NavLinks items={nav} /></div>}
          <div className="ml-auto flex items-center">
            <span className="mr-1 hidden max-w-48 truncate text-sm lg:block">{userName}</span>
            <Link href="/sifre-degistir" className={`${quiet} hidden sm:inline-flex`}>Şifre değiştir</Link>
            <form action={logoutAction}><button type="submit" className={quiet}>Çıkış</button></form>
          </div>
        </div>
      </header>
      <main id="icerik" tabIndex={-1} className="mx-auto max-w-[1480px] px-4 py-6 outline-none sm:px-6 sm:py-8">{children}</main>
    </>
  );
}

import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { APP_NAME } from "@/lib/env";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";
import { Toaster } from "@/components/ui/toaster";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  robots: { index: false, follow: false },
};

/** Tema çerezden okunur ve ilk HTML'e yazılır; sayfa yanlış renkte açılıp dönmez. */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return <html lang="tr" data-tema={theme}><body className="min-h-dvh">{children}<Toaster /></body></html>;
}

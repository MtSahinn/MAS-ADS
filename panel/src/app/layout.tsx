import type { Metadata } from "next";
import type { ReactNode } from "react";
import { APP_NAME } from "@/lib/env";
import { Toaster } from "@/components/ui/toaster";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="tr"><body className="min-h-dvh">{children}<Toaster /></body></html>;
}

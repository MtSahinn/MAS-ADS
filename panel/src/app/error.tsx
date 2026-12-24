"use client";
import Link from "next/link";
import { useEffect } from "react";
import { Button, buttonClass } from "@/components/ui";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  const digest = typeof error === "object" && error !== null && "digest" in error && typeof error.digest === "string" ? error.digest : null;
  return (
    <main className="mx-auto grid min-h-[70dvh] max-w-md content-center px-4">
      <div role="alert">
        <h1 className="text-3xl font-semibold">Sayfa açılamadı</h1>
        <p className="mt-2 text-soluk">Beklenmeyen bir sorun oluştu. Tekrar deneyin; sorun sürerse ajansınıza bildirin.</p>
        {digest && <p className="mt-2 text-sm text-soluk">Hata kodu: {digest}</p>}
      </div>
      <div className="mt-6 flex gap-2"><Button onClick={() => retry()}>Tekrar dene</Button><Link href="/" className={buttonClass("secondary")}>Panele dön</Link></div>
    </main>
  );
}

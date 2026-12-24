import Link from "next/link";
import { buttonClass } from "@/components/ui";

export const metadata = { title: "Sayfa bulunamadı" };

export default function NotFound() {
  return (
    <main className="mx-auto grid min-h-[70dvh] max-w-md content-center px-4">
      <h1 className="text-3xl font-semibold">Sayfa bulunamadı</h1>
      <p className="mt-2 text-soluk">Adres hatalı olabilir veya bu sayfayı görme yetkiniz olmayabilir.</p>
      <p className="mt-6"><Link href="/" className={buttonClass()}>Panele dön</Link></p>
    </main>
  );
}

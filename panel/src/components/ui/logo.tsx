import Image from "next/image";
import clsx from "clsx";

/** İki logo da sayfadadır, hangisinin görüneceğini CSS seçer: tema değişince görsel beklenmez. */
export function Logo({ className }: { className?: string }) {
  const p = { alt: "Digitalization Solutions", width: 195, height: 44, loading: "eager" } as const;
  return (
    <>
      <Image {...p} src="/logo.png" className={clsx("w-auto gunduz:hidden", className)} />
      <Image {...p} src="/logo-gunduz.png" className={clsx("hidden w-auto gunduz:block", className)} />
    </>
  );
}

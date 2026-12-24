"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export type NavItem = { href: string; label: string; /** Bu öneklerle başlayan sayfalarda da etkin sayılır. */ also?: string[]; exact?: boolean };

export function NavLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  // Telefonda menü yana kayar; açık sayfanın adı ekran dışında kalmasın.
  useEffect(() => {
    const box = nav.current, on = box?.querySelector('[aria-current="page"]');
    if (!box || !on) return;
    const b = box.getBoundingClientRect(), a = on.getBoundingClientRect();
    if (a.right > b.right) box.scrollLeft += a.right - b.right; else if (a.left < b.left) box.scrollLeft -= b.left - a.left;
  }, [path]);
  return (
    <nav ref={nav} aria-label="Ana menü" className="-mb-px flex gap-3.5 overflow-x-auto [scrollbar-width:none] sm:gap-5">
      {items.map((i) => {
        const active = path === i.href || (!i.exact && path.startsWith(`${i.href}/`)) || !!i.also?.some((a) => path.startsWith(a));
        return (
          <Link key={i.href} href={i.href} aria-current={active ? "page" : undefined}
            className={`inline-flex min-h-11 items-center border-b-2 transition-colors duration-150 xl:min-h-16 text-sm whitespace-nowrap -outline-offset-2 ${active ? "border-ana font-medium text-murekkep" : "border-transparent text-soluk hover:text-murekkep"}`}>
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}

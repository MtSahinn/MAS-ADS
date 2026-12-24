"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string; /** Bu öneklerle başlayan sayfalarda da etkin sayılır. */ also?: string[]; exact?: boolean };

export function NavLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Ana menü" className="-mb-px flex gap-3.5 overflow-x-auto sm:gap-5">
      {items.map((i) => {
        const active = path === i.href || (!i.exact && path.startsWith(`${i.href}/`)) || !!i.also?.some((a) => path.startsWith(a));
        return (
          <Link key={i.href} href={i.href} aria-current={active ? "page" : undefined}
            className={`inline-flex min-h-11 items-center border-b-2 transition-colors duration-150 lg:min-h-16 text-sm whitespace-nowrap -outline-offset-2 ${active ? "border-ana font-medium text-murekkep" : "border-transparent text-soluk hover:text-murekkep"}`}>
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}

"use client";
import Link from "next/link";
import { Badge } from "@/components/ui";
import { Select } from "@/components/ui/select";
import { formatMicros } from "@/lib/reports/format";
import type { SpendBusiness, SpendReport } from "@/lib/reports/spend";
import type { CurrencyOption } from "@/lib/reports/types";
import { useFilterNav } from "./filter-frame";

const ALL = "hepsi";
const amounts = (lines: CurrencyOption[]) => lines.map((l) => formatMicros(l.costMicros, l.currency));

/** Seçim adreste durur. Geniş ekranda tutarlı liste, telefonda aynı seçeneklerle tek satırlık kutu. */
export function SpendBusinesses({ businesses, all, selected }: { businesses: SpendBusiness[]; all: SpendReport["all"]; selected: string | null }) {
  const { go, href } = useFilterNav();
  const rows = [
    { id: null, name: "Tüm işletmeler", active: true, demo: all.demo, lines: all.lines, none: "Harcama yok" },
    ...businesses.map((b) => ({ ...b, none: b.hasAccounts ? "Harcama yok" : "Hesap yok" })),
  ];
  // Gerçek hesap varken demo tutarları toplama katılmaz; satır bunu söylemezse toplam eksik sanılır.
  const realOnly = !all.demo && businesses.some((b) => b.demo);
  return (
    <section className="rounded-[var(--radius-kart)] bg-yuzey p-5">
      <h2 className="mb-3 text-lg font-semibold">İşletmeler</h2>
      <Select label="İşletme" className="w-full lg:hidden" value={selected ?? ALL} onChange={(v) => go({ isletme: v === ALL ? null : v })}
        options={rows.map((r) => ({ value: r.id ?? ALL, label: `${r.name}${r.demo ? " (Demo)" : r.id === null && realOnly ? " (Demo hariç)" : ""}: ${amounts(r.lines).join(" · ") || r.none}` }))} />
      <ul className="-mx-3 hidden max-h-[28rem] space-y-0.5 overflow-y-auto lg:block">
        {rows.map((r) => {
          const on = r.id === selected;
          return (
            <li key={r.id ?? ALL}>
              <Link href={href({ isletme: r.id })} prefetch={false} scroll={false} aria-current={on ? "true" : undefined}
                onNavigate={(e) => { e.preventDefault(); go({ isletme: r.id }); }}
                className={`flex min-h-11 items-center justify-between gap-3 rounded-md px-3 py-1.5 text-sm -outline-offset-2 transition-colors duration-150 ${on ? "bg-ana-acik font-medium" : "hover:bg-yuzey-2"}`}>
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="min-w-0 break-words">{r.name}</span>
                  {r.demo && <Badge>Demo</Badge>}{r.id === null && realOnly && <Badge>Demo hariç</Badge>}{!r.active && <Badge>Pasif</Badge>}
                </span>
                <span className={`sayi shrink-0 text-right whitespace-nowrap ${r.lines.length ? "" : "font-normal text-soluk"}`}>
                  {r.lines.length ? amounts(r.lines).map((a) => <span key={a} className="block">{a}</span>) : r.none}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

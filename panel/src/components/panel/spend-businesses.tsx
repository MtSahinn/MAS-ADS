"use client";
import { Badge } from "@/components/ui";
import { formatMicros } from "@/lib/reports/format";
import type { SpendBusiness, SpendReport } from "@/lib/reports/spend";
import type { CurrencyOption } from "@/lib/reports/types";
import { useCustomerChoice } from "./customer-choice";

const amounts = (lines: CurrencyOption[]) => lines.map((l) => formatMicros(l.costMicros, l.currency));

/** Üst çubuktaki müşteri seçimini tutarlarla birlikte gösterir ve değiştirir. Telefonda gizlidir: üst çubuktaki kutu zaten elin altındadır. */
export function SpendBusinesses({ businesses, all }: { businesses: SpendBusiness[]; all: SpendReport["all"] }) {
  const { selected, pick } = useCustomerChoice();
  const rows = [
    { id: null, name: "Tüm işletmeler", active: true, demo: all.demo, lines: all.lines, none: "Harcama yok" },
    ...businesses.map((b) => ({ ...b, none: b.hasAccounts ? "Harcama yok" : "Hesap yok" })),
  ];
  // Gerçek hesap varken demo tutarları toplama katılmaz; satır bunu söylemezse toplam eksik sanılır.
  const realOnly = !all.demo && businesses.some((b) => b.demo);
  return (
    <section className="hidden rounded-[var(--radius-kart)] bg-yuzey p-5 lg:block">
      <h2 className="mb-3 text-lg font-semibold">İşletmeler</h2>
      <ul className="-mx-3 max-h-[28rem] space-y-0.5 overflow-y-auto">
        {rows.map((r) => {
          const on = r.id === selected;
          return (
            <li key={r.id ?? "hepsi"}>
              <button type="button" aria-current={on ? "true" : undefined} onClick={() => pick(r.id)}
                className={`flex min-h-11 w-full text-left items-center justify-between gap-3 rounded-md px-3 py-1.5 text-sm -outline-offset-2 transition-colors duration-150 ${on ? "bg-ana-acik font-medium" : "hover:bg-yuzey-2"}`}>
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="min-w-0 break-words">{r.name}</span>
                  {r.demo && <Badge>Demo</Badge>}{r.id === null && realOnly && <Badge>Demo hariç</Badge>}{!r.active && <Badge>Pasif</Badge>}
                </span>
                <span className={`sayi shrink-0 text-right whitespace-nowrap ${r.lines.length ? "" : "font-normal text-soluk"}`}>
                  {r.lines.length ? amounts(r.lines).map((a) => <span key={a} className="block">{a}</span>) : r.none}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

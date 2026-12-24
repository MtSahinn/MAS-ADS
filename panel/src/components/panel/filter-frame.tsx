"use client";
import { usePathname, useRouter } from "next/navigation";
import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { createContext, useContext, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { PLATFORM_LABEL } from "@/lib/ads/platforms";
import { buttonClass } from "@/components/ui";
import type { Platform } from "@/lib/db/schema";
import { MAX_RANGE_DAYS, PRESETS, PRESET_LABEL, type Filters } from "@/lib/reports/range";
import { Select } from "@/components/ui/select";
import { Segmented } from "./segmented";

type Patch = Record<string, string | null>;
type Props = {
  filters: Filters; today: string; platforms?: Platform[]; currencies?: string[]; currency?: string | null; children: ReactNode;
  /** Filtre değişirken adreste korunacak ek parametreler. Burada adı geçmeyen parametre düşer. */
  keep?: Patch;
  /** Doluysa dikey yerleşim: solda filtre ve altında bu içerik, sağda children. */
  aside?: ReactNode;
  /** Dikey yerleşimde iki sütunun altında, tam genişlikte. */
  below?: ReactNode;
};
type FilterNav = { go: (patch: Patch) => void; href: (patch: Patch) => string };
const FilterNavContext = createContext<FilterNav | null>(null);
/** FilterFrame içindeki seçimler dönemi ve diğer filtreleri koruyarak adresi değiştirir. */
export function useFilterNav(): FilterNav {
  const nav = useContext(FilterNavContext);
  if (!nav) throw new Error("useFilterNav yalnızca FilterFrame içinde kullanılır.");
  return nav;
}
const selectClass = "h-10 rounded-md border border-kenar bg-zemin px-3 text-sm";

/** Filtre satırı ve kapsadığı içerik. Yeni veri gelirken önceki görünüm soluk halde yerinde kalır. */
export function FilterFrame({ filters, today, platforms = [], currencies = [], currency, children, keep, aside, below }: Props) {
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  const [custom, setCustom] = useState(filters.preset === "ozel");
  const [error, setError] = useState<string | null>(null);
  // Tarayıcının geri/ileri düğmesiyle dönem değişirse özel aralık alanı da ona uyar.
  const [seen, setSeen] = useState(filters.preset);
  if (seen !== filters.preset) { setSeen(filters.preset); setCustom(filters.preset === "ozel"); }

  function href(patch: Patch) {
    const q = new URLSearchParams();
    const now: Patch = {
      aralik: filters.preset, baslangic: filters.preset === "ozel" ? filters.range.from : null, bitis: filters.preset === "ozel" ? filters.range.to : null,
      platform: filters.platform, para: filters.currency, ...keep, ...patch,
    };
    for (const [k, v] of Object.entries(now)) if (v) q.set(k, v);
    return `${path}?${q}`;
  }
  const go = (patch: Patch) => start(() => router.push(href(patch), { scroll: false }));
  function submitCustom(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const from = String(f.get("baslangic") ?? ""), to = String(f.get("bitis") ?? "");
    if (!from || !to) return setError("İki tarihi de seçin.");
    if (from > to) return setError("Başlangıç, bitişten sonra olamaz.");
    setError(null);
    go({ aralik: "ozel", baslangic: from, bitis: to });
  }

  const vertical = aside !== undefined;
  const ranges = [...PRESETS.map((p) => ({ value: p as Filters["preset"], label: PRESET_LABEL[p] })), { value: "ozel" as const, label: "Özel aralık" }];
  const range = custom ? "ozel" : filters.preset;
  const pickRange = (v: Filters["preset"]) => { if (v === "ozel") return setCustom(true); setCustom(false); setError(null); go({ aralik: v, baslangic: null, bitis: null }); };
  const status = <span role="status" className="text-sm text-soluk">{pending ? "Yükleniyor…" : ""}</span>;
  const currencySelect = currencies.length > 1 && (
    <Select label="Para birimi" value={currency ?? ""} onChange={(v) => go({ para: v })} options={currencies.map((c) => ({ value: c, label: c }))} />
  );
  const dateInput = `${selectClass} ${vertical ? "w-full min-w-0" : ""}`;
  const customForm = custom && (
    <form key={`${filters.range.from}${filters.range.to}`} onSubmit={submitCustom} className={vertical ? "grid grid-cols-2 items-center gap-2" : "flex flex-wrap items-end gap-2"}>
      <label className="min-w-0 text-sm"><span className="mb-1 block text-soluk">Başlangıç</span>
        <input type="date" name="baslangic" required max={today} defaultValue={filters.range.from} aria-describedby="aralik-notu" className={dateInput} /></label>
      <label className="min-w-0 text-sm"><span className="mb-1 block text-soluk">Bitiş</span>
        <input type="date" name="bitis" required max={today} defaultValue={filters.range.to} aria-describedby="aralik-notu" className={dateInput} /></label>
      <button type="submit" disabled={pending} className={buttonClass("secondary")}>Uygula</button>
      <p id="aralik-notu" role={error ? "alert" : undefined} className={`self-center text-sm ${error ? "text-hata" : "text-soluk"}`}>{error ?? `En fazla ${MAX_RANGE_DAYS} gün.`}</p>
    </form>
  );
  const dim = `transition-opacity ${pending ? "opacity-55" : ""}`;

  if (vertical) {
    return (
      <FilterNavContext value={{ go, href }}>
        <div className="grid items-start gap-4 lg:grid-cols-[21rem_minmax(0,1fr)] lg:gap-6">
          <div className="min-w-0 space-y-4 lg:space-y-6">
            <section className="space-y-3 rounded-[var(--radius-kart)] bg-yuzey p-5">
              <div className="flex min-h-6 items-center justify-between gap-3"><h2 className="text-lg font-semibold">Tarih</h2>{status}</div>
              {/* Dar sütuna tek sıra sığmaz; seçenekler kaydırma gerektirmeden iki sütunda durur. */}
              <ToggleGroup aria-label="Tarih aralığı" value={[range]} onValueChange={(v) => { const next = v[0] as Filters["preset"] | undefined; if (next) pickRange(next); }} className="grid grid-cols-2 gap-0.5 rounded-md border border-cizgi p-0.5 sm:grid-cols-3 lg:grid-cols-2">
                {ranges.map((o) => (
                  <Toggle key={o.value} value={o.value} className="min-h-10 rounded px-3 text-left text-sm whitespace-nowrap text-soluk -outline-offset-2 transition-colors duration-150 hover:text-murekkep data-[pressed]:bg-cizgi data-[pressed]:font-medium data-[pressed]:text-murekkep">{o.label}</Toggle>
                ))}
              </ToggleGroup>
              {customForm}
              {currencySelect && <div className="flex items-center justify-between gap-3 text-sm text-soluk"><span aria-hidden="true">Para birimi</span>{currencySelect}</div>}
            </section>
            <div aria-busy={pending} className={dim}>{aside}</div>
          </div>
          <div aria-busy={pending} className={`min-w-0 ${dim}`}>{children}</div>
        </div>
        {below && <div aria-busy={pending} className={`mt-4 lg:mt-6 ${dim}`}>{below}</div>}
      </FilterNavContext>
    );
  }
  return (
    <FilterNavContext value={{ go, href }}>
      <div className="mb-5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented label="Tarih aralığı" value={range} options={ranges} onChange={pickRange} />
          {platforms.length > 1 || filters.platform ? (
            <Select label="Platform" value={filters.platform ?? "hepsi"} onChange={(v) => go({ platform: v === "hepsi" ? null : v })}
              options={[{ value: "hepsi", label: "Tüm platformlar" }, ...[...new Set([...platforms, ...(filters.platform ? [filters.platform] : [])])].map((p) => ({ value: p as string, label: PLATFORM_LABEL[p] }))]} />
          ) : null}
          {currencySelect}
          {status}
        </div>
        {customForm}
      </div>
      <div aria-busy={pending} className={dim}>{children}</div>
    </FilterNavContext>
  );
}

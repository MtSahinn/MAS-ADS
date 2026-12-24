"use client";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { PLATFORM_LABEL } from "@/lib/ads/platforms";
import { buttonClass } from "@/components/ui";
import type { Platform } from "@/lib/db/schema";
import { MAX_RANGE_DAYS, PRESETS, PRESET_LABEL, type Filters } from "@/lib/reports/range";
import { Select } from "@/components/ui/select";
import { Segmented } from "./segmented";

type Props = { filters: Filters; today: string; platforms?: Platform[]; currencies?: string[]; currency?: string | null; children: ReactNode };
const selectClass = "h-10 rounded-md border border-cizgi bg-zemin px-3 text-sm";

/** Filtre satırı ve kapsadığı içerik. Yeni veri gelirken önceki görünüm soluk halde yerinde kalır. */
export function FilterFrame({ filters, today, platforms = [], currencies = [], currency, children }: Props) {
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  const [custom, setCustom] = useState(filters.preset === "ozel");
  const [error, setError] = useState<string | null>(null);
  // Tarayıcının geri/ileri düğmesiyle dönem değişirse özel aralık alanı da ona uyar.
  const [seen, setSeen] = useState(filters.preset);
  if (seen !== filters.preset) { setSeen(filters.preset); setCustom(filters.preset === "ozel"); }

  function go(patch: Record<string, string | null>) {
    const q = new URLSearchParams();
    const now: Record<string, string | null> = {
      aralik: filters.preset, baslangic: filters.preset === "ozel" ? filters.range.from : null, bitis: filters.preset === "ozel" ? filters.range.to : null,
      platform: filters.platform, para: filters.currency, ...patch,
    };
    for (const [k, v] of Object.entries(now)) if (v) q.set(k, v);
    start(() => router.push(`${path}?${q}`, { scroll: false }));
  }
  function submitCustom(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const from = String(f.get("baslangic") ?? ""), to = String(f.get("bitis") ?? "");
    if (!from || !to) return setError("İki tarihi de seçin.");
    if (from > to) return setError("Başlangıç, bitişten sonra olamaz.");
    setError(null);
    go({ aralik: "ozel", baslangic: from, bitis: to });
  }

  return (
    <>
      <div className="mb-5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented label="Tarih aralığı" value={custom ? "ozel" : filters.preset}
            options={[...PRESETS.map((p) => ({ value: p as Filters["preset"], label: PRESET_LABEL[p] })), { value: "ozel", label: "Özel aralık" }]}
            onChange={(v) => { if (v === "ozel") return setCustom(true); setCustom(false); setError(null); go({ aralik: v, baslangic: null, bitis: null }); }} />
          {platforms.length > 1 || filters.platform ? (
            <Select label="Platform" value={filters.platform ?? "hepsi"} onChange={(v) => go({ platform: v === "hepsi" ? null : v })}
              options={[{ value: "hepsi", label: "Tüm platformlar" }, ...[...new Set([...platforms, ...(filters.platform ? [filters.platform] : [])])].map((p) => ({ value: p as string, label: PLATFORM_LABEL[p] }))]} />
          ) : null}
          {currencies.length > 1 && (
            <Select label="Para birimi" value={currency ?? ""} onChange={(v) => go({ para: v })} options={currencies.map((c) => ({ value: c, label: c }))} />
          )}
          <span role="status" className="text-sm text-soluk">{pending ? "Yükleniyor…" : ""}</span>
        </div>
        {custom && (
          <form key={`${filters.range.from}${filters.range.to}`} onSubmit={submitCustom} className="flex flex-wrap items-end gap-2">
            <label className="text-sm"><span className="mb-1 block text-soluk">Başlangıç</span>
              <input type="date" name="baslangic" required max={today} defaultValue={filters.range.from} aria-describedby="aralik-notu" className={selectClass} /></label>
            <label className="text-sm"><span className="mb-1 block text-soluk">Bitiş</span>
              <input type="date" name="bitis" required max={today} defaultValue={filters.range.to} aria-describedby="aralik-notu" className={selectClass} /></label>
            <button type="submit" disabled={pending} className={buttonClass("secondary")}>Uygula</button>
            <p id="aralik-notu" role={error ? "alert" : undefined} className={`self-center text-sm ${error ? "text-hata" : "text-soluk"}`}>{error ?? `En fazla ${MAX_RANGE_DAYS} gün.`}</p>
          </form>
        )}
      </div>
      <div aria-busy={pending} className={`transition-opacity ${pending ? "opacity-55" : ""}`}>{children}</div>
    </>
  );
}

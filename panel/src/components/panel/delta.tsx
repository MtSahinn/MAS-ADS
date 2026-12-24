import { formatPercent } from "@/lib/reports/format";
import { change } from "@/lib/reports/metrics";

/** Önceki döneme göre değişim. Yön hem okla hem metinle verilir, yalnızca renge bırakılmaz. */
export function Delta({ now, before, good }: { now: number | null; before: number | null; good: "up" | "down" | null }) {
  const c = change(now, before);
  if (c === null) return <span className="text-soluk"><span aria-hidden="true">—</span><span className="sr-only">karşılaştırma yok</span></span>;
  if (Math.abs(c) < 0.0005) return <span className="text-soluk">değişmedi</span>;
  const up = c > 0;
  const tone = good === null ? "text-soluk" : (good === "up") === up ? "text-iyi" : "text-hata";
  return (
    <span className={`sayi whitespace-nowrap ${tone}`}>
      <span aria-hidden="true">{up ? "↑" : "↓"} </span>{formatPercent(Math.abs(c), Math.abs(c) >= 1 ? 0 : 1)}<span className="sr-only">{up ? " arttı" : " azaldı"}</span>
    </span>
  );
}

"use client";
import { PLATFORM_COLOR, PLATFORM_LABEL } from "@/lib/ads/platforms";
import type { Platform } from "@/lib/db/schema";
import { formatMicros, formatPercent } from "@/lib/reports/format";
import type { ProvinceSpend, SpendPlatform } from "@/lib/reports/spend";
import { donutArcs } from "./spend-arcs";

const SIZE = 256, RING = 30;
const share = (v: number) => (v === 1 ? "%100" : v > 0 && v < 0.001 ? "<%0,1" : formatPercent(v, 1));
export const legendId = (p: Platform) => `harcama-${p}`;

type Props = {
  platforms: SpendPlatform[]; provinces: ProvinceSpend; totalMicros: number; currency: string;
  selected: Platform | null; hovered: Platform | null; onHover: (p: Platform | null) => void; onSelect: (p: Platform | null) => void;
};

/** Halka ve açıklaması. Bütün değerler açıklamada yazılıdır; halka fareyle de seçilebilir, klavye açıklamadaki düğmeleri kullanır. */
export function SpendDonut({ platforms, provinces, totalMicros, currency, selected, hovered, onHover, onSelect }: Props) {
  const money = (v: number) => formatMicros(v, currency);
  const arcs = donutArcs(platforms.map((p) => p.costMicros), SIZE, RING);
  const active = hovered ?? selected;
  const place = active ? platforms.find((p) => p.platform === active)!.provinces : provinces;
  const top = place.rows[0];
  const toggle = (p: Platform) => onSelect(selected === p ? null : p);
  const text = platforms.filter((p) => p.costMicros > 0).map((p) => `${PLATFORM_LABEL[p.platform]} ${share(p.share)}`).join(", ");

  return (
    <div className="grid items-center gap-x-10 gap-y-6 md:grid-cols-[auto_minmax(0,1fr)]">
      <div className="relative mx-auto" style={{ width: SIZE, height: SIZE }}>
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={text ? `Harcamanın platformlara dağılımı: ${text}.` : "Bu dönemde harcama yok."}>
          {totalMicros <= 0 && <circle cx={SIZE / 2} cy={SIZE / 2} r={(SIZE - RING) / 2} fill="none" stroke="var(--color-cizgi)" strokeWidth={RING} />}
          {platforms.map((p, i) => arcs[i] && (
            <path key={p.platform} d={arcs[i]} fillRule="evenodd" fill={PLATFORM_COLOR[p.platform]} onClick={() => toggle(p.platform)}
              onPointerEnter={(e) => { if (e.pointerType === "mouse") onHover(p.platform); }} onPointerLeave={() => onHover(null)}
              className={`cursor-pointer transition-opacity duration-150 motion-reduce:transition-none ${active && active !== p.platform ? "opacity-35" : ""}`} />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 m-auto flex h-36 w-40 flex-col items-center justify-center text-center">
          {totalMicros <= 0 ? <p className="text-sm text-soluk">Harcama yok</p> : (
            <>
              <p className="text-xs text-soluk">En çok harcanan il</p>
              {top ? (
                <>
                  <p className="mt-1 max-w-full font-baslik text-lg leading-tight font-semibold tracking-[-0.01em] break-words">{top.name}</p>
                  <p className="sayi mt-0.5 text-sm">{money(top.costMicros)}</p>
                  {place.tied > 0 && <p className="text-xs text-soluk">{place.tied} ilde daha aynı tutar</p>}
                </>
              ) : <p className="mt-1 text-sm">{place.reported ? "İl bilinmiyor" : "Konum verisi yok"}</p>}
              <p className="mt-1 text-xs text-soluk">{active ? PLATFORM_LABEL[active] : "Tüm platformlar"}</p>
            </>
          )}
        </div>
      </div>
      <ul aria-label="Platformlar" className="w-full max-w-2xl divide-y divide-cizgi/60">
        {platforms.map((p) => {
          const label = PLATFORM_LABEL[p.platform], on = selected === p.platform, own = p.provinces.rows[0];
          const row = "relative grid min-h-11 w-full grid-cols-[0.75rem_minmax(0,1fr)_auto_3.75rem] items-center gap-x-3 px-2 text-left text-sm";
          // Harcaması olmayan platformda seçilecek ayrıntı yoktur; satır yazı olarak kalır.
          if (p.costMicros <= 0) {
            return (
              <li key={p.platform} className={`${row} text-soluk`}>
                <span aria-hidden="true" className="size-3 rounded-sm border border-current opacity-50" />
                <span>{label}</span>
                <span className="col-span-2 text-right">{p.status === "none" ? "Bağlı değil" : p.status === "other" ? `Hesap para birimi: ${p.otherCurrencies.join(", ")}` : <span className="sayi">0</span>}</span>
              </li>
            );
          }
          return (
            <li key={p.platform}>
              <button type="button" id={legendId(p.platform)} aria-pressed={on} onClick={() => toggle(p.platform)}
                onPointerEnter={(e) => { if (e.pointerType === "mouse") onHover(p.platform); }} onPointerLeave={() => onHover(null)}
                onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) onHover(p.platform); }} onBlur={() => onHover(null)}
                className={`${row} cursor-pointer -outline-offset-2 transition-colors duration-150 ${on ? "bg-yuzey-2" : "hover:bg-yuzey-2"}`}>
                <span aria-hidden="true" className="size-3 rounded-sm" style={{ background: PLATFORM_COLOR[p.platform] }} />
                <span className={on ? "font-medium" : ""}>{label}</span>
                <span className="sayi text-right font-semibold whitespace-nowrap">{money(p.costMicros)}</span>
                <span className="sayi text-right text-soluk">{share(p.share)}</span>
                <span className="sr-only">{own ? `En çok harcanan il: ${own.name}, ${money(own.costMicros)}` : "Konum verisi yok"}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

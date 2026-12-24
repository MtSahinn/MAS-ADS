"use client";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, buttonClass } from "@/components/ui";
import { Bilgi } from "@/components/ui/bilgi";
import type { Platform } from "@/lib/db/schema";
import { formatDay, formatMicros, formatPercent, formatRange } from "@/lib/reports/format";
import { METRIC_INFO } from "@/lib/reports/metrics";
import type { SpendReport } from "@/lib/reports/spend";
import { useFilterNav } from "./filter-frame";
import { SpendBoxes } from "./spend-boxes";
import { legendId, SpendDonut } from "./spend-donut";

/** Harcamanın bu kadarı bir ile bağlanamıyorsa ortadaki il tek başına yanıltır, not düşülür. */
const UNKNOWN_NOTE = 0.2;
type Props = { report: Omit<SpendReport, "businesses" | "all"> };

export function SpendOverview({ report }: Props) {
  const { go } = useFilterNav();
  const [picked, setPicked] = useState<Platform | null>(null);
  const [over, setOver] = useState<Platform | null>(null);
  const { currency, totalMicros, lastSpend } = report;
  const spending = report.platforms.filter((p) => p.costMicros > 0);
  // Tarih veya işletme değişince seçili platformun harcaması kalmayabilir; o durumda tümü gösterilir.
  const real = (p: Platform | null) => spending.find((x) => x.platform === p)?.platform ?? null;
  const selected = real(picked), name = report.selected?.name ?? "Tüm işletmeler";

  if (currency === null) {
    return (
      <section className="rounded-[var(--radius-kart)] bg-yuzey p-5">
        <h2 className="text-lg font-semibold break-words">{name}</h2>
        <p className="mt-2 text-sm text-soluk">{report.selected ? "Bu işletmeye bağlı reklam hesabı yok." : "Henüz bağlı reklam hesabı yok."} Hesap bağlandığında harcama dağılımı burada görünür.</p>
        <Link href="/admin/baglantilar" className={`${buttonClass("secondary")} mt-4`}>Hesap bağla</Link>
      </section>
    );
  }

  const place = (selected && report.platforms.find((p) => p.platform === selected)?.provinces) || report.provinces;
  const notes = [
    report.excludedDemo && "Demo hesaplar toplama dahil değil.",
    report.demo && "Tutarlar demo hesaplardan geliyor, gerçek harcama değildir.",
    report.currencies.length > 1 && `Yalnızca ${currency} hesapları gösteriliyor, para birimleri birbirine eklenmez.`,
    totalMicros > 0 && place.rows.length > 0 && place.unknownShare >= UNKNOWN_NOTE && `İli bilinmeyen harcama: ${formatPercent(place.unknownShare, 0)}.`,
  ].filter((n) => typeof n === "string");

  return (
    <div className="space-y-4 lg:space-y-6">
      <section className="rounded-[var(--radius-kart)] bg-yuzey p-5">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold">Harcama dağılımı</h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm break-words text-soluk">{name}{report.demo && <Badge tone="warn">Demo veri</Badge>}</p>
          </div>
          <dl className="sm:text-right">
            <dt className="flex items-center gap-1.5 text-sm text-soluk sm:justify-end">Toplam harcama<Bilgi label="Toplam harcama">{METRIC_INFO.costMicros}</Bilgi></dt>
            <dd className="font-baslik text-3xl font-semibold tracking-[-0.02em] whitespace-nowrap">{formatMicros(totalMicros, currency)}</dd>
          </dl>
        </div>
        <SpendDonut platforms={report.platforms} provinces={report.provinces} totalMicros={totalMicros} currency={currency} selected={selected} hovered={real(over)} onHover={setOver} onSelect={setPicked} />
        {notes.length > 0 && <p className="mt-5 text-sm text-soluk">{notes.join(" ")}</p>}
      </section>
      {totalMicros > 0 ? (
        <SpendBoxes platforms={selected ? spending.filter((p) => p.platform === selected) : spending} currency={currency}
          action={selected && <Button variant="quiet" onClick={() => { document.getElementById(legendId(selected))?.focus({ preventScroll: true }); setPicked(null); }}>Tüm platformları göster</Button>} />
      ) : (
        <section className="rounded-[var(--radius-kart)] bg-yuzey p-5">
          <h2 className="text-lg font-semibold">Seçilen dönemde harcama yok</h2>
          <p className="mt-1.5 text-sm text-soluk">{lastSpend
            ? `${report.demo ? "Demo" : "Gerçek"} hesaplarda harcama olan son gün ${formatDay(lastSpend.to)}. Daha geniş bir tarih aralığı seçin veya doğrudan o döneme gidin.`
            : `${report.demo ? "Demo" : "Gerçek"} hesaplarda kayıtlı harcama yok.`}</p>
          {lastSpend && <Button variant="secondary" className="mt-4 whitespace-normal" onClick={() => go({ aralik: "ozel", baslangic: lastSpend.from, bitis: lastSpend.to })}>{formatRange(lastSpend)} dönemini göster</Button>}
        </section>
      )}
    </div>
  );
}

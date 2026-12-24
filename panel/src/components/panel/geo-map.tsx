"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { Bilgi } from "@/components/ui/bilgi";
import { PLATFORM_LABEL } from "@/lib/ads/platforms";
import type { GeoLevel } from "@/lib/db/schema";
import { levelOf, startIn, startPlace, type LandView, type MapView } from "@/lib/geo/start";
import { DASH, formatMetric, formatPercent } from "@/lib/reports/format";
import { METRIC, METRIC_INFO, ratio, type MetricKey } from "@/lib/reports/metrics";
import { naturalScale, NO_DATA_FILL, ZERO_FILL } from "@/lib/reports/scale";
import type { GeoReport, GeoRow } from "@/lib/reports/types";
import { MapCanvas, type Box, type Shape } from "./map-canvas";
import { Segmented } from "./segmented";

type MapFile = { viewBox: string; locations: Shape[] };
type LandFile = { viewBox: string; provinces: Shape[]; districts?: Shape[]; gemeenten?: Shape[] };
type MapMetric = Extract<MetricKey, "costMicros" | "impressions" | "clicks" | "ctr" | "conversions">;
const METRICS: MapMetric[] = ["costMicros", "impressions", "clicks", "ctr", "conversions"];
const ADDITIVE = new Set<MetricKey>(["costMicros", "impressions", "clicks", "conversions"]);
const VIEWS = ["nl", "tr", "world"] as const;
const VIEW_LABEL: Record<MapView, string> = { nl: "Hollanda", tr: "Türkiye", world: "Dünya" };
const FILE: Record<MapView, string> = { nl: "/maps/nl.json", tr: "/maps/tr.json", world: "/maps/world.json" };
const HEIGHT: Record<MapView, string> = { nl: "h-[25rem] sm:h-[36rem]", tr: "h-[17rem] sm:h-auto sm:aspect-[33538/14427]", world: "aspect-[10100/6660]" };
/** İl ve ilçe haritası olan ülkeler. postal: posta kodu sınırlarının klasörü, yoksa en alt düzey ilçedir. */
const LAND: Record<LandView, { postal: string | null; search: string; placeholder: string; source: string }> = {
  nl: { postal: "/maps/nl-pc4", search: "İl, ilçe, mahalle veya posta kodu ara", placeholder: "İlçe, mahalle veya posta kodu", source: "Sınırlar: CBS, Kadaster ve PDOK, CC BY 4.0" },
  tr: { postal: null, search: "İl veya ilçe ara", placeholder: "İl veya ilçe", source: "Sınırlar: © OpenStreetMap katkıcıları (ODbL), geoBoundaries" },
};
const WORD: Record<GeoLevel, { one: string; many: string; breakdown: string }> = {
  country: { one: "ülke", many: "Ülkeler", breakdown: "ülke kırılımında" },
  region: { one: "il", many: "İller", breakdown: "il kırılımında" },
  city: { one: "ilçe", many: "İlçeler", breakdown: "ilçe kırılımında" },
  postal: { one: "mahalle", many: "Mahalleler", breakdown: "mahalle kırılımında" },
};
/** Eşleşmeyen kayıtlar: "?NL:ad" ülkesi, "?TR-34:ad" ili bilinen, "?:ad" bilinmeyen. */
const OFF_MAP: Record<MapView, RegExp> = { nl: /^\?(NL)?:/, tr: /^\?(TR(-\d{2})?)?:/, world: /^\?/ };
const LIST_LIMIT = 100;
const EMPTY: Shape[] = [];

const files = new Map<string, Promise<unknown>>();
function load<T>(url: string): Promise<T> {
  let p = files.get(url);
  if (!p) {
    p = fetch(url).then((r) => { if (!r.ok) throw new Error(`Harita alınamadı (${r.status})`); return r.json(); });
    files.set(url, p);
    p.catch(() => files.delete(url));
  }
  return p as Promise<T>;
}
/** Dosyaları birlikte yükler. Liste değişirken eldeki dosyalar kalır, harita boşalmaz. */
function useFiles(urls: string[]) {
  const key = urls.join("|");
  const [data, setData] = useState<Record<string, unknown>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    if (key) Promise.all(key.split("|").map(async (u) => [u, await load(u)] as const)).then(
      (list) => { if (live) { setFailed(null); setData((d) => ({ ...d, ...Object.fromEntries(list) })); } },
      () => { if (live) setFailed(key); },
    );
    return () => { live = false; };
  }, [key, attempt]);
  return { data, failed: failed === key, retry: () => { setFailed(null); setAttempt((n) => n + 1); } };
}
const plain = (s: string) => s.toLocaleLowerCase("tr").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i");

export function GeoMap({ reports, currency }: { reports: Record<GeoLevel, GeoReport>; currency: string }) {
  const start = useMemo(() => startPlace(reports), [reports]);
  const [view, setView] = useState<MapView>(start.view);
  const [detail, setDetail] = useState<GeoLevel>(start.detail);
  /** İçine girilen il veya ilçe. */
  const [scope, setScope] = useState<string | null>(start.scope);
  const [metric, setMetric] = useState<MapMetric>("costMicros");
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const listRef = useRef<HTMLDivElement>(null);

  // Yeni dönem veya filtre başka bir başlangıç yeri veriyorsa oraya geçilir; aynıysa kullanıcının bulunduğu yer korunur.
  const startKey = `${start.view}|${start.scope}`;
  const [applied, setApplied] = useState(startKey);
  if (applied !== startKey) { setApplied(startKey); reset(start.view); }

  const land = view === "world" ? null : LAND[view];
  const has = (l: GeoLevel) => reports[l].rows.some((r) => levelOf(view, r.code) === l);
  /** Kapsam bir ilçe: posta kodları gösterilir. */
  const inDistrict = scope !== null && levelOf(view, scope) === "city";
  const level: GeoLevel = view === "world" ? "country" : inDistrict ? "postal" : detail;
  const word = WORD[level], report = reports[level];
  const { kind, label } = METRIC[metric];
  const shortLabel = metric === "ctr" ? "CTR" : label;
  const between = (a: number, b: number) => [...new Set([a, b].map((v) => formatMetric(v, kind, currency, true)))].join(" – ");
  const show = (v: number | null) => formatMetric(v, kind, currency);

  /* ---------- Sınır dosyaları ---------- */
  const main = useFiles([FILE[view]]);
  const file = main.data[FILE[view]], landFile = land ? (file as LandFile | undefined) : undefined, flat = land ? undefined : (file as MapFile | undefined);
  const provinces = landFile?.provinces ?? EMPTY, districts = landFile?.districts ?? landFile?.gemeenten ?? EMPTY;
  const province = inDistrict ? districts.find((g) => g.code === scope)?.parent : scope;
  const pcUrls = land?.postal && landFile && level === "postal" ? (province ? [province] : provinces.map((p) => p.code)).map((c) => `${land.postal}/${c}.json`) : [];
  const pc = useFiles(pcUrls);
  const pcKey = pcUrls.join("|");
  const pcReady = pcUrls.every((u) => pc.data[u]);
  const failed = main.failed || pc.failed;

  const { shapes, backdrop, borders, focus, viewBox } = useMemo(() => {
    if (!landFile) return { shapes: flat?.locations ?? EMPTY, backdrop: EMPTY, borders: EMPTY, focus: null, viewBox: flat?.viewBox ?? "0 0 1 1" };
    const list = level === "region" ? provinces
      : level === "city" ? districts.filter((s) => !scope || s.parent === scope)
        : pcReady ? (pcKey ? pcKey.split("|") : []).flatMap((u) => (pc.data[u] as MapFile).locations).filter((s) => !inDistrict || s.parent === scope) : EMPTY;
    const target = scope ? (provinces.find((p) => p.code === scope) ?? districts.find((g) => g.code === scope)) : undefined;
    return {
      shapes: list, backdrop: scope || list.length === 0 ? districts : EMPTY, borders: scope ? (target ? [target] : EMPTY) : level === "region" ? EMPTY : provinces,
      focus: (target?.box ?? null) as Box | null, viewBox: landFile.viewBox,
    };
  }, [landFile, flat, provinces, districts, level, scope, inDistrict, pcReady, pcKey, pc.data]);

  /* ---------- Veri ---------- */
  const { rows, offMap, byCode, share, names } = useMemo(() => {
    const order = (a: GeoRow, b: GeoRow) => (b[metric] ?? -1) - (a[metric] ?? -1) || a.name.localeCompare(b.name, "tr");
    const here = report.rows.filter((r) => !scope || r.parents.includes(scope)).sort(order);
    const rows = here.filter((r) => levelOf(view, r.code) !== null), offMap = here.filter((r) => OFF_MAP[view].test(r.code));
    const total = ADDITIVE.has(metric) ? [...rows, ...offMap].reduce((n, r) => n + (r[metric] ?? 0), 0) : 0;
    const names = new Map([...provinces, ...districts, ...shapes].map((s) => [s.code, s.name]));
    return { rows, offMap, names, byCode: new Map(Object.values(reports).flatMap((r) => r.rows).map((r) => [r.code, r])), share: (v: number | null) => (total > 0 ? ratio(v, total) : null) };
  }, [report, reports, view, scope, metric, provinces, districts, shapes]);
  const nameOf = (code: string) => byCode.get(code)?.name ?? names.get(code) ?? code;

  const scale = useMemo(() => naturalScale(rows.map((r) => r[metric])), [rows, metric]);
  const { fills, labels, order } = useMemo(() => {
    const fills = new Map<string, string>(), labels = new Map<string, string>();
    for (const r of rows) {
      const color = scale.colorOf(r[metric]);
      if (color) fills.set(r.code, color);
      labels.set(r.code, `${r.name}: ${METRIC[metric].label} ${r[metric] === null ? "verisi yok" : formatMetric(r[metric], METRIC[metric].kind, currency)}`);
    }
    return { fills, labels, order: rows.map((r) => r.code) };
  }, [rows, scale, metric, currency]);

  const found = useMemo(() => {
    const q = plain(query.trim());
    if (q.length < 2) return null;
    const pool = view === "world" ? rows : [...reports.region.rows, ...reports.city.rows, ...reports.postal.rows].filter((r) => levelOf(view, r.code) !== null);
    return pool.filter((r) => plain(r.name).includes(q)).sort((a, b) => Number(plain(b.name).startsWith(q)) - Number(plain(a.name).startsWith(q)));
  }, [query, view, reports, rows]);
  const list = found ?? rows, visible = all ? list : list.slice(0, LIST_LIMIT);

  /* ---------- Gezinme ---------- */
  function reset(next: MapView) {
    const at = next === "world" ? null : startIn(reports, next);
    setView(next); setScope(at?.scope ?? null); setDetail(at?.detail ?? "region"); setSelected(null); setHovered(null); setQuery(""); setAll(false);
  }
  function enter(code: string | null, l: GeoLevel) { setScope(code); setDetail(l); setSelected(null); setHovered(null); setQuery(""); setAll(false); }
  function select(code: string | null) {
    setSelected(code);
    const box = listRef.current, row = code ? box?.querySelector<HTMLElement>(`[data-row="${CSS.escape(code)}"]`) : null;
    // scrollIntoView tüm sayfayı kaydırabilir; yalnızca liste kaydırılır.
    if (box && row) {
      const top = row.offsetTop, head = 40;
      if (top - head < box.scrollTop) box.scrollTop = top - head;
      else if (top + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + row.offsetHeight - box.clientHeight;
    }
  }
  /** Bir il veya ilçeye tıklamak içine girer; altında veri yoksa yalnızca seçer. */
  function open(code: string) {
    const at = land && levelOf(view, code);
    if (at === "region" && has("city")) return enter(code, "city");
    if (at === "city" && has("postal")) return enter(code, "postal");
    const parent = at && at !== "region" ? byCode.get(code)?.parents[0] : undefined;
    if (found && at && parent) { enter(parent, at); return setSelected(code); }
    select(code === selected ? null : code);
  }
  function up() {
    if (inDistrict && province) enter(province, "city"); else if (scope) enter(null, "region");
  }
  function pick(l: GeoLevel) {
    if (l === "region") enter(null, l); else if (l === "city" && inDistrict && province) enter(province, l);
    else { setDetail(l); setSelected(null); setAll(false); }
  }

  /* ---------- Metinler ---------- */
  const focusCode = selected ?? scope, focusRow = focusCode ? byCode.get(focusCode) : undefined;
  const names2 = (l: GeoReport["platforms"]) => l.map((p) => PLATFORM_LABEL[p]).join(" ve ");
  const conversionNote = metric === "conversions" && report.withoutConversions.length > 0
    ? `${names2(report.withoutConversions)} ${word.breakdown} dönüşüm vermiyor. ${report.withConversions.length > 0 ? `Gösterilen sayılar kısmi toplamdır; yalnızca ${names2(report.withConversions)} dönüşümlerini içerir.` : "Bu nedenle haritada dönüşüm gösterilemiyor."}`
    : null;
  const silent = level === "city" || level === "postal" ? reports.region.platforms.filter((p) => !report.platforms.includes(p)) : [];
  const parentCost = view === "world" ? null : (scope ? byCode.get(scope) : reports.country.rows.find((r) => r.code === view.toUpperCase()))?.costMicros ?? null;
  const covered = parentCost ? ratio(rows.reduce((n, r) => n + r.costMicros, 0), parentCost) : null;
  const parentName = scope ? nameOf(scope) : VIEW_LABEL[view];
  const levels: GeoLevel[] = land?.postal ? ["region", "city", "postal"] : ["region", "city"];
  const crumbs = scope ? [{ code: null as string | null, name: VIEW_LABEL[view] }, ...(province && province !== scope ? [{ code: province, name: nameOf(province) }] : []), { code: scope, name: nameOf(scope) }] : [];

  return (
    <section aria-labelledby={`${uid}-baslik`} className="min-w-0 overflow-hidden rounded-[var(--radius-kart)] bg-yuzey">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
        <h2 id={`${uid}-baslik`} className="text-xl font-semibold">Reklamlar nereye ulaştı?</h2>
        <Segmented label="Harita" value={view} options={VIEWS.map((v) => ({ value: v, label: VIEW_LABEL[v] }))} onChange={reset} />
      </div>
      <div className="mt-4 grid border-t border-cizgi lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="min-w-0 p-5">
          <div className="flex flex-wrap items-center gap-3">
            <Segmented label="Harita ölçüsü" value={metric} onChange={setMetric} options={METRICS.map((m) => ({ value: m, label: m === "ctr" ? "CTR" : METRIC[m].label }))} />
            {land && <Segmented label="Ayrıntı" value={level} onChange={pick} options={levels.map((l) => ({ value: l, label: WORD[l].many }))} />}
          </div>
          {crumbs.length > 0 && (
            <nav aria-label="Harita konumu" className="mt-3">
              <ol className="flex flex-wrap items-center gap-2 text-sm">
                {crumbs.map((c, i) => (
                  <li key={c.code ?? view} className="flex items-center gap-2">
                    {i > 0 && <span aria-hidden="true" className="text-soluk">/</span>}
                    {i === crumbs.length - 1 ? <span aria-current="location" className="font-medium">{c.name}</span>
                      : <button type="button" className="min-h-8 text-ana underline-offset-4 hover:underline" onClick={() => enter(c.code, c.code ? "city" : "region")}>{c.name}</button>}
                  </li>
                ))}
              </ol>
            </nav>
          )}
          {conversionNote && <p className="mt-3 rounded-md bg-uyari-acik px-3 py-2 text-sm text-uyari">{conversionNote}</p>}
          {silent.length > 0 && <p className="mt-3 text-sm text-soluk">{names2(silent)} {word.one} bilgisi vermiyor. Bu görünüm yalnızca {report.platforms.length ? names2(report.platforms) : "Google Ads"} verisini içerir.</p>}
          {rows.length === 0 && <p className="mt-3 text-sm text-soluk">Bu dönem için {parentName} içinde {word.one} düzeyinde veri yok.</p>}

          <div className={`relative mt-4 overflow-hidden rounded-md ${HEIGHT[view]}`}>
            {file ? (
              <MapCanvas viewBox={viewBox} shapes={shapes} backdrop={backdrop} borders={borders} focus={focus} stroke={view === "world" || (districts.length > 500 && level === "city" && !scope) ? 0.4 : level === "postal" && !scope ? 0.2 : 0.7} fills={fills} labels={labels} order={order} prefix={uid}
                label={`${parentName} haritası, ${word.many.toLocaleLowerCase("tr")}. ${label}. Ok tuşlarıyla gezin${land ? ", Enter ile içine girin, Escape ile geri dönün" : ", Escape ile seçimi kaldırın"}.`}
                selected={selected} hovered={hovered} onHover={setHovered} onSelect={select} onOpen={open} onUp={up}
                tip={(c) => { const r = byCode.get(c); return <><p className="sayi text-base font-semibold">{r ? show(r[metric]) : "Veri yok"}</p><p>{nameOf(c)}</p>{r?.place && <p className="text-soluk">{r.place}</p>}</>; }} />
            ) : !failed && <div role="status" className="grid h-full place-items-center bg-zemin text-sm text-soluk">Harita yükleniyor…</div>}
            {failed && (
              <div role="alert" className="absolute inset-0 grid place-content-center justify-items-center gap-3 bg-yuzey/90 text-center text-sm">
                <p>Harita yüklenemedi. Değerler listede görünmeye devam ediyor.</p>
                <Button variant="secondary" onClick={() => { if (main.failed) main.retry(); if (pc.failed) pc.retry(); }}>Tekrar dene</Button>
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-soluk">
            <span className="font-medium text-murekkep">{shortLabel}</span>
            {scale.classes.map((c) => (
              <span key={c.color} className="sayi inline-flex items-center gap-1.5 whitespace-nowrap">
                <span aria-hidden="true" className="h-3 w-4 rounded-[2px]" style={{ background: c.color }} />
                {between(c.min, c.max)}
              </span>
            ))}
            {scale.hasZero && <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-4 rounded-[2px]" style={{ background: ZERO_FILL }} />0</span>}
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span aria-hidden="true" className="h-3 w-4 rounded-[2px] border border-[var(--harita-cizgi)]" style={{ background: NO_DATA_FILL }} />Veri yok</span>
          </div>

          <div className="mt-5 min-h-24 border-t border-cizgi pt-4">
            {focusCode ? (
              <>
                <h3 className="font-semibold">{nameOf(focusCode)}{focusRow?.place && <span className="ml-2 text-sm font-normal text-soluk">{focusRow.place}</span>}</h3>
                {focusRow ? (
                  <dl className="mt-2 grid grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-3 xl:grid-cols-6">
                    {([...METRICS, "cpc"] as const).map((k) => (
                      <div key={k} className="min-w-0">
                        <dt className="flex items-center gap-1.5 text-xs text-soluk">{k === "ctr" ? "CTR" : k === "cpc" ? "TBM" : METRIC[k].label}<Bilgi label={METRIC[k].label}>{METRIC_INFO[k]}</Bilgi></dt>
                        <dd className="sayi font-medium">{formatMetric(focusRow[k], METRIC[k].kind, currency)}{k === "conversions" && focusRow.conversionsPartial && <span className="text-sm font-normal text-soluk"> (kısmi)</span>}</dd>
                      </div>
                    ))}
                  </dl>
                ) : <p className="mt-1 text-sm text-soluk">Bu dönemde burada kaydedilmiş gösterim yok.</p>}
                {focusRow?.conversions === null && <p className="mt-2 text-xs text-soluk">Dönüşüm: platform bu kırılımda bilgi vermiyor.</p>}
                {view === "world" && (focusCode === "NL" || focusCode === "TR") && <Button variant="quiet" className="mt-2 -ml-4" onClick={() => reset(focusCode === "NL" ? "nl" : "tr")}>{focusCode === "NL" ? "Hollanda" : "Türkiye"} haritasını aç</Button>}
              </>
            ) : <p className="text-sm text-soluk">{land?.postal ? "Bir ile veya ilçeye tıklayarak içine girin." : land && level === "region" && has("city") ? "Bir ile tıklayarak ilçelerini açın." : `Ayrıntılar için haritadan veya listeden bir ${word.one} seçin.`}</p>}
          </div>

          {offMap.length > 0 && (
            <details className="mt-4 text-sm">
              <summary className="inline-block py-1 text-ana">Haritada yeri olmayan kayıtlar ({offMap.length})</summary>
              <p className="mt-1 text-xs text-soluk">Platformun bildirdiği bu kayıtlar haritadaki bir yerle eşleşmedi. Paylara dahildir.</p>
              <ul className="sayi mt-2 max-h-48 divide-y divide-cizgi overflow-y-auto">
                {offMap.map((r) => <li key={r.code} className="flex justify-between gap-4 py-1.5 pr-1"><span className="min-w-0 break-words">{r.name}</span><span className="whitespace-nowrap">{show(r[metric])}</span></li>)}
              </ul>
            </details>
          )}
          <div className="mt-4 max-w-prose space-y-1 text-xs text-soluk">
            {covered !== null && covered < 0.98 && rows.length > 0 && <p>Bu görünüm, {parentName} harcamasının {formatPercent(covered, 0)} kadarını yerleştirebiliyor. Kalanında platform {word.one} bilgisi vermedi.</p>}
            {level === "postal" && <p>Mahalle görünümü 4 haneli posta kodu bölgelerini gösterir. Ad, bölgenin en büyük bölümünü kaplayan mahalleye aittir.</p>}
            {land && <p>{land.source}</p>}
            {view === "world" && <p>Dünya haritası: @svg-maps/world, CC BY 4.0</p>}
          </div>
        </div>

        <div className="flex min-w-0 flex-col border-t border-cizgi lg:relative lg:border-t-0 lg:border-l">
          <div className="flex min-h-0 flex-col lg:absolute lg:inset-0">
            {(land || rows.length > 15) && (
              <div className="border-b border-cizgi p-3">
                <input type="search" spellCheck={false} autoComplete="off" value={query} onChange={(e) => { setQuery(e.target.value); setAll(false); }} aria-label={land ? land.search : `${word.one} ara`}
                  placeholder={land ? land.placeholder : "Listede ara"} className="h-10 w-full rounded-md border border-kenar bg-zemin px-3 text-sm placeholder:text-soluk hover:border-soluk/60" />
              </div>
            )}
            <div ref={listRef} tabIndex={0} role="region" aria-label={`${label}, ${word.one} listesi`} className="relative max-h-[30rem] min-h-0 flex-1 overflow-y-auto -outline-offset-2 lg:max-h-none">
              <table className="w-full text-sm">
                <caption className="sr-only">{`${label} değerine göre sıralı ${word.one} listesi`}</caption>
                <thead className="sticky top-0 z-10 bg-yuzey text-xs text-soluk shadow-[0_1px_0_var(--color-cizgi)]">
                  <tr>
                    <th scope="col" className="h-10 px-4 text-left font-medium">{found ? "Sonuçlar" : word.many} <span className="sayi font-normal">({list.length})</span></th>
                    <th scope="col" className="px-2 text-right font-medium">{shortLabel}</th>
                    <th scope="col" className="pr-4 pl-2 text-right font-medium">{ADDITIVE.has(metric) && !found ? "Pay" : "Gösterim"}</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r) => (
                    <tr key={r.code} data-row={r.code} className={`border-b border-cizgi/60 ${r.code === selected ? "bg-ana-acik" : r.code === hovered ? "bg-yuzey-2" : "hover:bg-yuzey-2"}`}>
                      <th scope="row" className="p-0 text-left font-normal">
                        <button type="button" aria-pressed={r.code === selected} onClick={() => open(r.code)} className="flex min-h-10 w-full items-center gap-2.5 py-1.5 pl-4 text-left -outline-offset-2">
                          <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-[2px]" style={{ background: found ? "transparent" : fills.get(r.code) ?? NO_DATA_FILL }} />
                          <span className="min-w-0"><span className="block break-words">{r.name}</span>{r.place && r.parents[0] !== scope && <span className="block text-xs text-soluk">{r.place}</span>}</span>
                        </button>
                      </th>
                      <td className="sayi px-2 text-right whitespace-nowrap">{show(r[metric])}</td>
                      <td className="sayi pr-4 pl-2 text-right whitespace-nowrap text-soluk">{ADDITIVE.has(metric) && !found ? (r[metric] === null ? DASH : formatPercent(share(r[metric]), 1)) : formatMetric(r.impressions, "count", currency)}</td>
                    </tr>
                  ))}
                  {list.length === 0 && <tr><td colSpan={3} className="px-4 py-8 text-center text-soluk">{found ? "Bu adla veri olan bir yer yok." : `Listelenecek ${word.one} yok.`}</td></tr>}
                </tbody>
              </table>
              {list.length > visible.length && <div className="p-3 text-center"><Button variant="quiet" onClick={() => setAll(true)}>{`${list.length} kaydın tümünü göster`}</Button></div>}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

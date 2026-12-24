"use client";
import { useMemo, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Bilgi } from "@/components/ui/bilgi";
import { formatDay, formatDayShort, formatMetric } from "@/lib/reports/format";
import { METRIC, METRIC_INFO, type MetricKey } from "@/lib/reports/metrics";
import type { DailyPoint } from "@/lib/reports/types";
import { Segmented } from "./segmented";

const KEYS: MetricKey[] = ["costMicros", "impressions", "clicks", "ctr", "conversions", "costPerConversion", "roas"];
const SHORT: Partial<Record<MetricKey, string>> = { ctr: "CTR", costPerConversion: "Dönüşüm maliyeti", roas: "ROAS" };
const MAIN = "var(--color-ana)", PREV = "var(--harita-sinir)";
type Point = { date: string; prevDate: string | null; value: number | null; prev: number | null };

export function TrendChart({ current, previous, currency }: { current: DailyPoint[]; previous: DailyPoint[]; currency: string }) {
  const [metric, setMetric] = useState<MetricKey>("costMicros");
  const { kind, label } = METRIC[metric];
  const data = useMemo<Point[]>(() => current.map((d, i) => ({ date: d.date, prevDate: previous[i]?.date ?? null, value: d[metric], prev: previous[i]?.[metric] ?? null })), [current, previous, metric]);
  const show = (v: number | null) => formatMetric(v, kind, currency);
  const empty = data.every((d) => d.value === null && d.prev === null);
  /** İki yanı boş olan tek günler çizgide görünmez; onlara nokta konur. */
  const alone = (i: number, key: "value" | "prev") => data[i]?.[key] != null && data[i - 1]?.[key] == null && data[i + 1]?.[key] == null;
  const dot = (key: "value" | "prev", color: string) => function Dot(p: { cx?: number; cy?: number; index?: number }) {
    return p.index !== undefined && p.cx !== undefined && p.cy !== undefined && alone(p.index, key)
      ? <circle key={p.index} cx={p.cx} cy={p.cy} r={4} fill={color} stroke="var(--color-yuzey)" strokeWidth={2} /> : <g key={p.index} />;
  };

  return (
    <div>
      <div className="flex items-center gap-3">
        <div className="min-w-0"><Segmented label="Grafik ölçüsü" value={metric} onChange={setMetric} options={KEYS.map((k) => ({ value: k, label: SHORT[k] ?? METRIC[k].label }))} /></div>
        <Bilgi label={label}>{METRIC_INFO[metric]}</Bilgi>
      </div>
      <ul className="mt-4 mb-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-soluk">
        <li className="flex items-center gap-2"><span aria-hidden="true" className="h-0.5 w-4" style={{ background: MAIN }} />Seçilen dönem</li>
        <li className="flex items-center gap-2"><span aria-hidden="true" className="h-0.5 w-4" style={{ background: PREV }} />Önceki dönem</li>
      </ul>
      {empty ? <p className="grid h-64 place-items-center text-sm text-soluk">Bu ölçü için hesaplanabilir veri yok.</p> : (
        <div className="h-64 w-full sm:h-72" role="group" aria-label={`${label}, günlük çizgi grafik. Değerler aşağıdaki tabloda da var.`}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--color-cizgi)" />
              <XAxis dataKey="date" tickFormatter={formatDayShort} minTickGap={36} tickLine={false} axisLine={{ stroke: "var(--color-cizgi)" }} tick={{ fontSize: 12, fill: "var(--color-soluk)" }} tickMargin={8} />
              <YAxis width={64} domain={[0, "auto"]} tickFormatter={(v: number) => formatMetric(v, kind, currency, true)} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--color-soluk)" }} />
              <Tooltip isAnimationActive={false} cursor={{ stroke: "var(--color-soluk)", strokeWidth: 1 }} content={({ active, payload }) => {
                const p = payload?.[0]?.payload as Point | undefined;
                if (!active || !p) return null;
                return (
                  <div className="rounded-md border border-cizgi bg-yuzey-2 px-3 py-2 text-xs">
                    <Row color={MAIN} value={show(p.value)} label={formatDay(p.date)} />
                    {p.prevDate && <Row color={PREV} value={show(p.prev)} label={formatDay(p.prevDate)} />}
                  </div>
                );
              }} />
              <Line dataKey="prev" type="linear" stroke={PREV} strokeWidth={1.5} dot={dot("prev", PREV)} activeDot={{ r: 4, fill: PREV, stroke: "var(--color-yuzey)", strokeWidth: 2 }} isAnimationActive={false} />
              <Area dataKey="value" type="linear" stroke={MAIN} strokeWidth={2} fill="none" dot={dot("value", MAIN)} activeDot={{ r: 5, fill: MAIN, stroke: "var(--color-yuzey)", strokeWidth: 2 }} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
      <details className="mt-3 text-sm">
        <summary className="inline-block cursor-pointer py-1 text-ana">Günlük değerleri tablo olarak göster</summary>
        <div tabIndex={0} role="region" aria-label={`${label}, günlük tablo`} className="relative mt-2 max-h-72 overflow-auto border-t border-cizgi">
          <table className="sayi w-full text-left">
            <thead className="sticky top-0 bg-yuzey text-xs text-soluk"><tr><th scope="col" className="py-2 pr-3 font-medium">Gün</th><th scope="col" className="py-2 pr-3 text-right font-medium">{label}</th><th scope="col" className="py-2 pr-1 text-right font-medium">Önceki dönem</th></tr></thead>
            <tbody>{data.map((d) => (
              <tr key={d.date} className="border-t border-cizgi"><th scope="row" className="py-1.5 pr-3 font-normal whitespace-nowrap">{formatDay(d.date)}</th><td className="py-1.5 pr-3 text-right">{show(d.value)}</td><td className="py-1.5 pr-1 text-right text-soluk">{show(d.prev)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

function Row({ color, value, label }: { color: string; value: string; label: string }) {
  return <p className="flex items-center gap-2 py-0.5"><span aria-hidden="true" className="h-0.5 w-3" style={{ background: color }} /><span className="sayi text-sm font-semibold">{value}</span><span className="text-soluk">{label}</span></p>;
}

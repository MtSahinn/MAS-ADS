"use client";
import { memo, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { NO_DATA_FILL } from "@/lib/reports/scale";

export type Box = [x: number, y: number, width: number, height: number];
export type Shape = { code: string; name: string; path: string; parent?: string; box?: Box };

const Shapes = memo(function Shapes({ shapes, fills, labels, selected, prefix, stroke }: {
  shapes: Shape[]; fills: Map<string, string>; labels: Map<string, string>; selected: string | null; prefix: string; stroke: number;
}) {
  return shapes.map((l) => (
    <path key={l.code} id={`${prefix}-${l.code}`} data-code={l.code} role="option" aria-selected={l.code === selected} aria-label={labels.get(l.code) ?? `${l.name}: veri yok`}
      d={l.path} fill={fills.get(l.code) ?? NO_DATA_FILL} stroke="var(--harita-cizgi)" strokeWidth={stroke} vectorEffect="non-scaling-stroke" className="cursor-pointer" />
  ));
});
/** Etkileşimsiz çizimler: kapsam dışındaki komşular ve üst birim sınırları. */
const Lines = memo(function Lines({ shapes, fill, stroke, width }: { shapes: Shape[]; fill: string; stroke: string; width: number }) {
  return <g pointerEvents="none" aria-hidden="true">{shapes.map((l) => <path key={l.code} d={l.path} fill={fill} stroke={stroke} strokeWidth={width} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}</g>;
});

type Props = {
  viewBox: string; shapes: Shape[]; backdrop?: Shape[]; borders?: Shape[]; focus?: Box | null; stroke: number;
  fills: Map<string, string>; labels: Map<string, string>; label: string; prefix: string;
  selected: string | null; hovered: string | null; order: string[]; tip: (code: string) => ReactNode;
  onHover: (code: string | null) => void; onSelect: (code: string | null) => void; onOpen: (code: string) => void; onUp: () => void;
};
const NONE: Shape[] = [];

/** Harita çizimi: yakınlaşma, imleç kutusu ve klavyeyle gezinme. Verinin ne olduğunu bilmez. */
export function MapCanvas({ viewBox, shapes, backdrop = NONE, borders = NONE, focus, stroke, fills, labels, label, prefix, selected, hovered, order, tip, onHover, onSelect, onOpen, onUp }: Props) {
  const svg = useRef<SVGSVGElement>(null), tipBox = useRef<HTMLDivElement>(null);
  const centers = useRef<{ shapes: Shape[]; at: { code: string; x: number; y: number }[] } | null>(null);
  const [vx = 0, vy = 0, vw = 1, vh = 1] = viewBox.split(/\s+/).map(Number);
  // Çizim alanı viewBox'tan genişse yakınlaşma boş kalan yanları da kullanır.
  const [aspect, setAspect] = useState(0);
  useEffect(() => {
    if (!svg.current) return;
    const o = new ResizeObserver(([e]) => { if (e && e.contentRect.height > 0) setAspect(e.contentRect.width / e.contentRect.height); });
    o.observe(svg.current);
    return () => o.disconnect();
  }, []);
  let transform = "translate(0px, 0px) scale(1)";
  if (focus) {
    const k = Math.min(60, 0.88 * Math.min(Math.max(vw, vh * aspect) / focus[2], Math.max(vh, aspect ? vw / aspect : 0) / focus[3]));
    transform = `translate(${vx + vw / 2 - k * (focus[0] + focus[2] / 2)}px, ${vy + vh / 2 - k * (focus[1] + focus[3] / 2)}px) scale(${k})`;
  }
  const codeAt = (e: { target: EventTarget }) => (e.target as Element).getAttribute?.("data-code") ?? null;
  const outline = (code: string | null, width: number) => {
    const l = code ? shapes.find((x) => x.code === code) : undefined;
    return l && <path d={l.path} fill="none" stroke="var(--color-murekkep)" strokeWidth={width} strokeLinejoin="round" vectorEffect="non-scaling-stroke" pointerEvents="none" aria-hidden="true" />;
  };

  function onMove(e: PointerEvent<SVGSVGElement>) {
    if (e.pointerType !== "mouse") return;
    onHover(codeAt(e));
    const el = tipBox.current, box = el?.parentElement?.getBoundingClientRect();
    if (!el || !box) return;
    const x = Math.min(Math.max(e.clientX - box.left + 14, 0), box.width - 224), y = e.clientY - box.top;
    el.style.transform = `translate(${x}px, ${y > 90 ? y - 82 : y + 18}px)`;
  }
  function onKey(e: KeyboardEvent<SVGSVGElement>) {
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (e.key === "Escape") return selected ? onSelect(null) : onUp();
    if (e.key === "Enter" && selected) return onOpen(selected);
    if (e.key === "Home" || e.key === "End") { e.preventDefault(); return onSelect(order.at(e.key === "Home" ? 0 : -1) ?? null); }
    if (!dir || !svg.current) return;
    e.preventDefault();
    if (centers.current?.shapes !== shapes) {
      centers.current = { shapes, at: [...svg.current.querySelectorAll<SVGPathElement>("path[data-code]")].map((p) => {
        const b = p.getBBox();
        return { code: p.dataset.code!, x: b.x + b.width / 2, y: b.y + b.height / 2 };
      }) };
    }
    const from = centers.current.at.find((c) => c.code === selected);
    if (!from) return onSelect(order[0] ?? shapes[0]?.code ?? null);
    let best: string | null = null, score = Infinity;
    for (const c of centers.current.at) {
      const dx = c.x - from.x, dy = c.y - from.y, along = dx * dir[0]! + dy * dir[1]!;
      if (along <= 0) continue;
      const s = along + 2.5 * Math.abs(dx * dir[1]! - dy * dir[0]!);
      if (s < score) { score = s; best = c.code; }
    }
    if (best) onSelect(best);
  }

  return (
    <>
      <svg ref={svg} viewBox={viewBox} className="block h-full w-full touch-manipulation overflow-visible outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ana" role="listbox" tabIndex={0} aria-label={label}
        aria-activedescendant={selected ? `${prefix}-${selected}` : undefined} onPointerMove={onMove} onPointerLeave={() => onHover(null)}
        onClick={(e) => { const c = codeAt(e); if (c) onOpen(c); else onSelect(null); }} onKeyDown={onKey}>
        <g className="harita-kat" style={{ transform }}>
          {backdrop.length > 0 && <Lines shapes={backdrop} fill="var(--harita-zemin)" stroke="var(--harita-zemin-cizgi)" width={0.6} />}
          <Shapes shapes={shapes} fills={fills} labels={labels} selected={selected} prefix={prefix} stroke={stroke} />
          {borders.length > 0 && <Lines shapes={borders} fill="none" stroke="var(--harita-sinir)" width={1} />}
          {outline(hovered, 1.5)}{outline(selected, 2.25)}
        </g>
      </svg>
      <div ref={tipBox} aria-hidden="true" className={`pointer-events-none absolute top-0 left-0 z-10 w-max max-w-56 rounded-md border border-cizgi bg-yuzey-2 px-3 py-2 text-xs ${hovered ? "" : "invisible"}`}>{hovered && tip(hovered)}</div>
    </>
  );
}

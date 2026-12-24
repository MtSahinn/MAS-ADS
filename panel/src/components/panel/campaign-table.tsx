"use client";
import { Dialog } from "@base-ui/react/dialog";
import { unstable_rethrow } from "next/navigation";
import { useMemo, useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";
import { setCampaignBudgetAction, setCampaignStatusAction } from "@/app/panel/actions";
import { Badge, Button, Field, Notice } from "@/components/ui";
import { Bilgi } from "@/components/ui/bilgi";
import { isReadOnly, PLATFORM_LABEL } from "@/lib/ads/platforms";
import type { ActionResult } from "@/lib/contracts";
import type { CampaignStatus } from "@/lib/db/schema";
import { DASH, formatMetric, formatMicros, parseMoneyToMicros } from "@/lib/reports/format";
import { METRIC, METRIC_INFO, type MetricKey } from "@/lib/reports/metrics";
import type { CampaignRow } from "@/lib/reports/types";

type Sort = { key: "name" | "status" | "dailyBudgetMicros" | MetricKey; desc: boolean };
/** cap: müşterinin günlük bütçe tavanı. isAdmin değilse ve cap null ise bütçe değiştirilemez. */
export type ManageRights = { isAdmin: boolean; capMicros: number | null };

const STATUS: Record<CampaignStatus, { label: string; dot: string; order: number }> = {
  active: { label: "Etkin", dot: "bg-iyi", order: 0 }, paused: { label: "Duraklatıldı", dot: "bg-soluk", order: 1 }, removed: { label: "Silinmiş", dot: "bg-cizgi", order: 2 },
};
const METRICS: MetricKey[] = ["costMicros", "impressions", "clicks", "ctr", "conversions", "costPerConversion", "roas"];
const SHORT: Partial<Record<MetricKey, string>> = { ctr: "CTR", costPerConversion: "Dön. maliyeti", roas: "ROAS" };
const FIRST = 25;

const budgetBlock = (c: CampaignRow, m: ManageRights): string | null =>
  c.budgetShared ? "Ortak bütçe" : c.dailyBudgetMicros === null ? "Reklam seti düzeyinde" : !m.isAdmin && m.capMicros === null ? "" : null;

export function CampaignTable({ rows, currency, manage }: { rows: CampaignRow[]; currency: string; manage: ManageRights | null }) {
  const [sort, setSort] = useState<Sort>({ key: "costMicros", desc: true });
  const [all, setAll] = useState(false);
  const [dialog, setDialog] = useState<{ kind: "status" | "budget"; row: CampaignRow } | null>(null);

  const sorted = useMemo(() => {
    const value = (r: CampaignRow) => (sort.key === "status" ? STATUS[r.status].order : r[sort.key]);
    return [...rows].sort((a, b) => {
      const x = value(a), y = value(b);
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1; // değeri olmayanlar daima sonda
      const d = typeof x === "string" ? x.localeCompare(String(y), "tr") : x - Number(y);
      return sort.desc ? -d : d;
    });
  }, [rows, sort]);

  const head = (key: Sort["key"], label: string, right = true, info?: MetricKey) => {
    const on = sort.key === key, arrow = <span aria-hidden="true" className="w-3 text-center">{on ? (sort.desc ? "↓" : "↑") : ""}</span>;
    return (
      <th key={key} scope="col" abbr={label} aria-sort={on ? (sort.desc ? "descending" : "ascending") : undefined} className={`p-0 font-medium ${key === "name" ? "sticky left-0 z-10 bg-yuzey" : ""}`}>
        {/* Açıklama düğmesi sıralama düğmesinin içinde değil, yanındadır; ok bu yüzden adın soluna geçer. */}
        <div className={`flex items-center ${info ? "pr-2" : ""}`}>
        <button type="button" onClick={() => setSort({ key, desc: on ? !sort.desc : key !== "name" && key !== "status" })}
          className={`flex min-h-10 w-full items-center gap-1 whitespace-nowrap -outline-offset-2 hover:text-murekkep ${info ? "pr-1.5" : "pr-2"} ${key === "name" ? "pl-5" : "pl-2"} ${right ? "justify-end" : ""} ${on ? "text-murekkep" : ""}`}>
          {info && arrow}{label}{!info && arrow}
        </button>
        {info && <Bilgi label={METRIC[info].label}>{METRIC_INFO[info]}</Bilgi>}
        </div>
      </th>
    );
  };

  return (
    <div>
      <div tabIndex={0} role="region" aria-label="Kampanya tablosu, yatay kaydırılabilir" className="relative -mx-5 overflow-x-auto -outline-offset-2">
        <table className="w-full min-w-max text-sm">
          <thead className="border-b border-cizgi text-xs text-soluk">
            <tr>
              {head("name", "Kampanya", false)}{head("status", "Durum", false)}{head("dailyBudgetMicros", "Günlük bütçe")}
              {METRICS.map((k) => head(k, SHORT[k] ?? METRIC[k].label, true, k))}
              {manage && <th scope="col" className="px-3 text-right font-medium"><span className="sr-only">İşlemler</span></th>}
            </tr>
          </thead>
          <tbody>
            {(all ? sorted : sorted.slice(0, FIRST)).map((c) => {
              const block = manage && c.status !== "removed" ? budgetBlock(c, manage) : null;
              return (
                <tr key={c.id} className="border-b border-cizgi/60 last:border-0">
                  <th scope="row" className="sticky left-0 z-10 w-44 max-w-44 bg-yuzey py-2.5 pr-3 pl-5 text-left font-normal sm:w-60 sm:max-w-60">
                    <span className="line-clamp-2 font-medium break-words" title={c.name}>{c.name}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-soluk"><span>{PLATFORM_LABEL[c.platform]}</span>{c.demo && <Badge>Demo</Badge>}</span>
                  </th>
                  <td className={`px-2 whitespace-nowrap ${c.status === "active" ? "" : "text-soluk"}`}><span aria-hidden="true" className={`mr-2 inline-block size-1.5 rounded-full align-middle ${STATUS[c.status].dot}`} />{STATUS[c.status].label}</td>
                  <td className="sayi px-2 text-right whitespace-nowrap">
                    {c.dailyBudgetMicros === null ? DASH : formatMicros(c.dailyBudgetMicros, currency)}
                    {(c.budgetShared || (c.dailyBudgetMicros === null && !isReadOnly(c))) && <span className="block text-xs text-soluk">{c.budgetShared ? "Ortak bütçe" : "Reklam seti düzeyinde"}</span>}
                  </td>
                  {METRICS.map((k) => <td key={k} className="sayi px-2 text-right whitespace-nowrap">{formatMetric(c[k], METRIC[k].kind, currency)}</td>)}
                  {manage && (
                    <td className="py-1.5 pr-5 pl-1">
                      {c.status !== "removed" && !isReadOnly(c) && (
                        <div className="flex justify-end gap-1">
                          {block === null && <Button variant="ghost" className="px-3" aria-label={`${c.name}: bütçeyi değiştir`} onClick={() => { setDialog({ kind: "budget", row: c }); }}>Bütçe</Button>}
                          <Button variant="ghost" className="w-20 px-3" aria-label={`${c.name}: ${c.status === "active" ? "duraklat" : "başlat"}`} onClick={() => { setDialog({ kind: "status", row: c }); }}>{c.status === "active" ? "Duraklat" : "Başlat"}</Button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!all && rows.length > FIRST && <div className="mt-3 text-center"><Button variant="quiet" onClick={() => setAll(true)}>{`${rows.length} kampanyanın tümünü göster`}</Button></div>}
      {dialog && manage && <ManageDialog key={dialog.kind + dialog.row.id} {...dialog} currency={currency} manage={manage}
        onClose={() => setDialog(null)} />}
    </div>
  );
}

function ManageDialog({ kind, row, currency, manage, onClose }: { kind: "status" | "budget"; row: CampaignRow; currency: string; manage: ManageRights; onClose: () => void }) {
  const [open, setOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState(row.dailyBudgetMicros === null ? "" : (row.dailyBudgetMicros / 1e6).toLocaleString("tr-TR", { useGrouping: false, maximumFractionDigits: 2 }));
  const [pending, start] = useTransition();
  const next = row.status === "active" ? "paused" : "active";
  const amount = parseMoneyToMicros(text);
  const verb = next === "paused" ? "Duraklat" : "Başlat";

  const run = (work: () => Promise<ActionResult>, message: string) => start(async () => {
    setError(null);
    let r: ActionResult;
    try { r = await work(); } catch (e) { unstable_rethrow(e); r = { ok: false, error: "Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin." }; }
    if (r.ok) { setOpen(false); toast.success(message); } else setError(r.error);
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    if (kind === "status") return run(() => setCampaignStatusAction(row.id, next), `“${row.name}” ${next === "paused" ? "duraklatıldı" : "başlatıldı"}.`);
    if (amount === null) return setError("Geçerli bir tutar girin. Örnek: 1.250,50");
    if (!manage.isAdmin && manage.capMicros !== null && amount > manage.capMicros) return setError(`En fazla ${formatMicros(manage.capMicros, currency, { exact: true })} girebilirsiniz.`);
    run(() => setCampaignBudgetAction(row.id, amount), `“${row.name}” günlük bütçesi ${formatMicros(amount, currency, { exact: true })} oldu.`);
  }

  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!pending) setOpen(o); }} onOpenChangeComplete={(o) => { if (!o) onClose(); }}>
      <Dialog.Portal>
      <Dialog.Backdrop className="perde fixed inset-0 z-40 bg-perde" />
      <Dialog.Popup className="pencere fixed top-1/2 left-1/2 z-50 w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-kart)] border border-cizgi bg-yuzey p-6 outline-none">
      <form onSubmit={submit} noValidate>
        <Dialog.Title className="text-xl font-semibold">{kind === "budget" ? "Günlük bütçeyi değiştir" : next === "paused" ? "Kampanya duraklatılsın mı?" : "Kampanya başlatılsın mı?"}</Dialog.Title>
        <p className="mt-2 text-sm break-words"><strong className="font-medium">{row.name}</strong> <span className="text-soluk">· {PLATFORM_LABEL[row.platform]}</span></p>
        {kind === "status" ? (
          <p className="mt-2 text-sm text-soluk">{next === "paused" ? "Bu kampanyanın reklamları yayından kalkar ve harcama durur. İstediğinizde yeniden başlatabilirsiniz." : `Bu kampanyanın reklamları yeniden yayınlanır ve harcama başlar${row.dailyBudgetMicros === null ? "" : `. Günlük bütçe: ${formatMicros(row.dailyBudgetMicros, currency)}`}.`}</p>
        ) : (
          <div className="mt-4">
            <Field id="gunluk-butce" label={`Yeni günlük bütçe (${currency})`} inputMode="decimal" autoComplete="off" autoFocus required value={text} onChange={(e) => { setText(e.target.value); setError(null); }}
              hint={amount === null ? "Örnek: 1.250,50" : `Kaydedilecek tutar: ${formatMicros(amount, currency, { exact: true })} / gün`} />
            <p className="mt-2 text-sm text-soluk">Şu anki bütçe: {formatMicros(row.dailyBudgetMicros, currency, { exact: true })}</p>
            {manage.capMicros !== null && <p className="text-sm text-soluk">{manage.isAdmin ? "Müşterinin kendi üst sınırı" : "Üst sınırınız"}: {formatMicros(manage.capMicros, currency, { exact: true })} / gün</p>}
          </div>
        )}
        <p className="mt-3 text-sm text-soluk">{row.demo ? "Demo veri: gerçek bir reklam hesabı etkilenmez." : `Değişiklik ${PLATFORM_LABEL[row.platform]} hesabınıza uygulanır.`}</p>
        {error && <div className="mt-3"><Notice tone="bad">{error}</Notice></div>}
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" disabled={pending} onClick={() => setOpen(false)}>Vazgeç</Button>
          <Button type="submit" variant={kind === "status" && next === "paused" ? "danger" : "primary"} disabled={pending}>{pending ? "Uygulanıyor…" : kind === "budget" ? "Bütçeyi kaydet" : verb}</Button>
        </div>
      </form>
      </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

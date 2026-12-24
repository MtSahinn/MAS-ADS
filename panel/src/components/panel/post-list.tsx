import Link from "next/link";
import { Badge, buttonClass, Card } from "@/components/ui";
import { Bilgi } from "@/components/ui/bilgi";
import { formatNumber, formatStamp } from "@/lib/reports/format";
import { nextLimit, postQuery, type PostFilters } from "@/lib/social/filters";
import { KIND_LABEL, NETWORK_LABEL, OPEN_LABEL } from "@/lib/social/networks";
import { POST_METRICS, sumPosts, type PostMetric, type PostRow } from "@/lib/social/queries";

const METRIC: Record<PostMetric, { label: string; info: string }> = {
  views: { label: "İzlenme", info: "Paylaşımın ekranda kaç kez görüntülendiği. Aynı kişi birden çok kez sayılabilir. Facebook, 100'den az beğenisi olan sayfalarda bu sayıyı vermez." },
  reach: { label: "Erişim", info: "Paylaşımı gören farklı kişilerin yaklaşık sayısı. Facebook, 100'den az beğenisi olan sayfalarda bu sayıyı vermez." },
  likes: { label: "Beğeni", info: "Paylaşımı beğenenlerin sayısı. Facebook'ta kalp, gülme gibi tüm tepkiler dahildir." },
  comments: { label: "Yorum", info: "Paylaşımın altına yazılan yorum sayısı." },
  shares: { label: "Paylaşma", info: "Paylaşımın başkalarına kaç kez gönderildiği veya yeniden paylaşıldığı." },
  saves: { label: "Kaydetme", info: "Paylaşımı sonra yeniden bakmak için kaydedenlerin sayısı. Facebook bu sayıyı vermez." },
};
const SORTED: Record<PostFilters["sort"], PostMetric | null> = { yeni: null, izlenme: "views", begeni: "likes" };

type Props = { rows: PostRow[]; total: number; filters: PostFilters; path: string; /** Müşteri adı satırda görünsün mü? */ showCustomer: boolean };

/** Geniş ekranda tablo, telefonda alt alta kart. display değiştiği için tablo rolleri elle yazılır. */
export function PostList({ rows, total, filters, path, showCustomer }: Props) {
  const sums = sumPosts(rows);
  const row = "max-lg:grid max-lg:grid-cols-3 max-lg:gap-x-3 max-lg:gap-y-2 max-lg:px-5 max-lg:py-4";
  const cell = "sayi lg:px-3 lg:py-3 lg:text-right lg:align-top lg:whitespace-nowrap";
  const next = nextLimit(filters.limit);
  return (
    <Card>
      <p className="mb-4 max-w-prose text-sm text-soluk">Sayılar, paylaşımın yayınlandığı günden son güncellemeye kadarki toplamlardır. Dönem süzgeci yalnızca o dönemde yayınlananları seçer.</p>
      <table role="table" className="-mx-5 block text-sm lg:table lg:w-[calc(100%+2.5rem)]">
        <caption className="sr-only">Paylaşımlar ve etkileşim sayıları</caption>
        <thead role="rowgroup" className="border-b border-cizgi text-xs text-soluk max-lg:hidden">
          <tr role="row">
            <th role="columnheader" scope="col" className="py-2 pr-3 pl-5 text-left font-medium">Paylaşım</th>
            {POST_METRICS.map((m) => (
              <th key={m} role="columnheader" scope="col" aria-sort={SORTED[filters.sort] === m ? "descending" : undefined} className={`px-3 text-right font-medium whitespace-nowrap ${SORTED[filters.sort] === m ? "text-murekkep" : ""}`}>
                {METRIC[m].label} <Bilgi label={METRIC[m].label}>{METRIC[m].info}</Bilgi>
              </th>
            ))}
            <th role="columnheader" scope="col" className="pr-5 pl-3"><span className="sr-only">Bağlantı</span></th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="max-lg:block">
          <tr role="row" className={`border-b border-cizgi bg-yuzey-2 ${row}`}>
            <th role="rowheader" scope="row" className="text-left font-medium max-lg:col-span-3 lg:py-3 lg:pr-3 lg:pl-5">Gösterilen {rows.length} paylaşımın toplamı</th>
            {POST_METRICS.map((m) => (
              <td key={m} role="cell" className={`${cell} font-medium`}>
                <span className="block text-xs font-normal text-soluk lg:hidden">{METRIC[m].label} <Bilgi label={METRIC[m].label}>{METRIC[m].info}</Bilgi></span>
                {formatNumber(sums[m].sum)}
                {sums[m].known > 0 && sums[m].known < rows.length && <span className="block text-xs font-normal text-soluk">{sums[m].known} paylaşımda</span>}
              </td>
            ))}
            <td role="cell" className="max-lg:hidden" />
          </tr>
          {rows.map((p) => (
            <tr key={p.id} role="row" className={`border-b border-cizgi/60 last:border-0 ${row}`}>
              <th role="rowheader" scope="row" className="text-left font-normal max-lg:col-span-3 lg:w-full lg:py-3 lg:pr-3 lg:pl-5">
                <div className="flex min-w-0 gap-3">
                  <Thumbnail post={p} />
                  <div className="min-w-0">
                    <p className={`line-clamp-2 max-w-prose wrap-anywhere ${p.caption ? "font-medium" : "text-soluk"}`}>{p.caption ?? "Açıklama yazılmamış"}</p>
                    <p className="mt-0.5 text-xs text-soluk">{NETWORK_LABEL[p.network]} · {KIND_LABEL[p.kind]} · <time dateTime={p.publishedAt.toISOString()}>{formatStamp(p.publishedAt)}</time></p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs wrap-anywhere text-soluk"><span className="min-w-0">{showCustomer ? `${p.customerName} · ${p.accountName}` : p.accountName}</span>{p.demo && <Badge>Demo</Badge>}</p>
                  </div>
                </div>
              </th>
              {POST_METRICS.map((m) => (
                <td key={m} role="cell" className={cell}><span className="block text-xs text-soluk lg:hidden">{METRIC[m].label}</span>{formatNumber(p[m])}</td>
              ))}
              <td role="cell" className={`lg:py-1 lg:pr-5 lg:pl-3 lg:text-right lg:align-top ${p.permalink ? "max-lg:col-span-3" : "max-lg:hidden"}`}>
                {p.permalink && <a href={p.permalink} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center whitespace-nowrap text-ana hover:underline">{OPEN_LABEL[p.network]}<span className="sr-only"> (yeni sekme)</span></a>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {total > rows.length && (
        <p className="mt-4 text-center text-sm text-soluk">
          {next > filters.limit
            ? <Link href={`${path}${postQuery({ ...filters, limit: next })}`} scroll={false} prefetch={false} className={buttonClass("secondary")}>{`Daha fazla göster (${rows.length} / ${total})`}</Link>
            : `${total} paylaşımın ${rows.length} tanesi gösteriliyor. Kalanlar için dönem seçin.`}
        </p>
      )}
    </Card>
  );
}

/** Kutu sabit 64 pikseldir: resim geç gelse de satır oynamaz. Resim oturum istediği için next/image üzerinden geçmez. */
function Thumbnail({ post }: { post: PostRow }) {
  return (
    <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded bg-yuzey-2 text-center text-xs text-soluk">
      {post.hasThumbnail
        ? <img src={`/api/gorsel/${post.id}`} alt="" width={64} height={64} loading="lazy" decoding="async" className="size-16 object-cover" />
        : post.kind === "text" ? "Yazı" : "Resim yok"}
    </span>
  );
}

import "server-only";
import { createHash } from "node:crypto";
import { addDays, dateIn } from "@/lib/ads/dates";
import type { RemotePost } from "@/lib/contracts";
import type { Network, PostKind } from "@/lib/db/schema";
import { POST_LIMIT, type SocialReader } from "./meta";

/** Örnek paylaşımlar. Hesap no + günden türetilir: aynı paylaşım her senkronda aynıdır, sayıları yaşıyla birlikte artıp durulur. */
const DAYS = 150;
const CAPTIONS: { text: string; kind: PostKind }[] = [
  { text: "Yeni sezon ürünlerimiz mağazada. Hafta içi 10.00 ile 19.00 arası bekleriz.", kind: "image" },
  { text: "Atölyeden kısa bir gün: ölçü alma, kesim, montaj.", kind: "video" },
  { text: "Bu ayın en çok sorulan beş sorusunu yanıtladık. Kaydırarak okuyabilirsiniz.", kind: "carousel" },
  { text: "Teslimat sonrası müşterimizin gönderdiği fotoğraf. Paylaşım için teşekkür ederiz.", kind: "image" },
  { text: "Hafta sonu açığız. Randevu için mesaj yazabilirsiniz.", kind: "text" },
  { text: "Önce ve sonra: iki haftada tamamlanan bir yenileme.", kind: "carousel" },
  { text: "Bakım önerisi: yüzeyi nemli bezle silin, kimyasal temizleyici kullanmayın.", kind: "video" },
  { text: "Ekibimize yeni katılan arkadaşlarımızla tanışın.", kind: "image" },
];
const TILES = [["#33516b", "#d9b56c"], ["#6b4a3a", "#e6d5b8"], ["#3f5d4e", "#d5dccb"], ["#5a4b6e", "#e3c7a4"], ["#8a6a2f", "#f0e6cf"], ["#2f5f66", "#e2b48f"]] as const;

const rnd = (...parts: (string | number)[]) => createHash("sha256").update(parts.join("|")).digest().readUInt32BE(0) / 2 ** 32;

/** Düz renkli, yazısız kare: gerçek bir fotoğraf sanılmaz. */
function tile(id: string): string {
  const [back, front] = TILES[Math.floor(rnd(id, "renk") * TILES.length)]!;
  const x = 60 + Math.round(rnd(id, "x") * 120), y = 60 + Math.round(rnd(id, "y") * 120), r = 34 + Math.round(rnd(id, "r") * 34);
  const shape = [
    `<circle cx="${x}" cy="${y}" r="${r}"/>`, `<rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}"/>`,
    `<path d="M${x} ${y - r} ${x + r} ${y + r} ${x - r} ${y + r}z"/>`,
  ][Math.floor(rnd(id, "sekil") * 3)];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="240" height="240" fill="${back}"/><g fill="${front}">${shape}</g></svg>`;
}

export function createDemoSocial(now: () => Date = () => new Date()): SocialReader {
  return {
    async fetchPosts(network, accountId) {
      const at = now(), today = dateIn("Europe/Istanbul", at);
      const posts: RemotePost[] = [];
      for (let i = 0; i < DAYS && posts.length < POST_LIMIT; i++) {
        const date = addDays(today, -i), id = `${accountId}-${date.replaceAll("-", "")}`;
        if (rnd(id, "var mi") > 0.3) continue;
        const publishedAt = new Date(`${date}T${String(9 + Math.floor(rnd(id, "saat") * 12)).padStart(2, "0")}:${String(Math.floor(rnd(id, "dakika") * 60)).padStart(2, "0")}:00+03:00`);
        if (publishedAt > at) continue;
        const pick = CAPTIONS[Math.floor(rnd(id, "metin") * CAPTIONS.length)]!;
        // Instagram'da resimsiz paylaşım olmaz.
        const kind: PostKind = network === "instagram" && pick.kind === "text" ? "image" : pick.kind;
        const age = (at.getTime() - publishedAt.getTime()) / 86_400_000;
        const views = Math.round((kind === "video" ? 5200 : 1400) * (0.4 + 1.4 * rnd(id, "izlenme")) * (network === "facebook" ? 0.5 : 1) * (1 - Math.exp(-(age + 0.2) / 3)));
        const part = (k: string, share: number) => Math.round(views * share * (0.6 + 0.8 * rnd(id, k)));
        posts.push({
          externalId: id, kind, caption: pick.text, permalink: null, publishedAt, thumbnailUrl: null,
          views, reach: Math.min(views, part("erisim", 0.7)), likes: part("begeni", 0.05), comments: part("yorum", 0.004), shares: part("paylasma", 0.006),
          saves: network === "facebook" ? null : part("kaydetme", 0.01),
        });
      }
      return { posts, warning: null };
    },
    async thumbnail(post) {
      if (post.kind === "text") return null;
      try {
        const { default: sharp } = await import("sharp");
        return await sharp(Buffer.from(tile(post.externalId))).webp({ quality: 78 }).toBuffer();
      } catch { return null; }
    },
  };
}

export const newDemoSocialId = (network: Network, unique: string) => `demo-${network}-${unique}`;

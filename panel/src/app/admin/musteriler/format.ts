import { formatAmount } from "@/lib/reports/format";

const format = new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Istanbul" });
export const formatDate = (d: Date | null) => (d ? format.format(d) : "—");

const ACTIONS: Record<string, string> = {
  "auth.login": "Giriş", "auth.logout": "Çıkış", "auth.reset_mail": "Şifre sıfırlama e-postası", "auth.password_reset": "Şifre e-posta bağlantısıyla değiştirildi",
  "auth.password_change": "Şifre değiştirildi", "customer.create": "Müşteri oluşturuldu", "customer.update": "Müşteri bilgileri güncellendi",
  "customer.activate": "Müşteri etkinleştirildi", "customer.deactivate": "Müşteri pasife alındı", "customer.password_reset": "Yönetici geçici şifre verdi",
  "campaign.pause": "Kampanya duraklatıldı", "campaign.activate": "Kampanya başlatıldı", "campaign.budget": "Kampanya bütçesi değiştirildi",
  "account.link": "Reklam hesabı bağlandı", "account.unlink": "Reklam hesabı kaldırıldı", "account.sync": "Hesap verileri güncellendi",
  "social.link": "Paylaşım hesabı bağlandı", "social.unlink": "Paylaşım hesabı kaldırıldı", "social.sync": "Paylaşımlar güncellendi",
  "connection.create": "Platform bağlantısı eklendi", "connection.delete": "Platform bağlantısı silindi", "admin.create": "Yönetici oluşturuldu",
};
export const actionLabel = (action: string) => ACTIONS[action] ?? action;

/** Kampanya işlemlerinde kimlik yerine ad ve "eski → yeni" değer; diğerlerinde hedef. */
export function describe(action: string, target: string | null, details: Record<string, unknown> | null): string | null {
  if (!action.startsWith("campaign.")) return target;
  const name = typeof details?.campaign === "string" ? details.campaign : target;
  const money = (v: unknown) => (typeof v === "number" ? formatAmount(v / 1e6, String(details?.currency ?? "")).trim() : "—");
  const move = action === "campaign.budget" ? `${money(details?.old)} → ${money(details?.new)}` : null;
  return [name, move].filter(Boolean).join(": ");
}

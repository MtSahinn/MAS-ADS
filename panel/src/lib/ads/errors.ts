import type { Platform } from "@/lib/db/schema";
import { PLATFORM_LABEL } from "./platforms";

export type AdsErrorKind = "auth" | "permission" | "rate" | "invalid" | "temporary" | "uncertain" | "unexpected" | "config";

const TEXT: Record<AdsErrorKind, string> = {
  auth: "bağlantısının süresi dolmuş veya izni iptal edilmiş. Yöneticinin hesabı yeniden bağlaması gerekir.",
  permission: "bu hesap için gerekli izni vermiyor.",
  rate: "istek sınırına ulaşıldı. Bir süre sonra yeniden deneyin.",
  invalid: "isteği kabul etmedi.",
  temporary: "şu anda yanıt vermiyor. Bir süre sonra yeniden deneyin.",
  uncertain: "isteğe zamanında yanıt vermedi; değişiklik uygulanmış olabilir. Yeniden denemeden önce hesabı senkronlayıp kontrol edin.",
  unexpected: "beklenmeyen bir yanıt verdi.",
  config: "bağlantısı eksik yapılandırılmış.",
};

/**
 * Platform hatası. `message` kullanıcıya gösterilebilir: platformun ham yanıtı, URL veya token içermez.
 * Teşhis için yalnızca platformun hata kodu taşınır.
 */
export class AdsApiError extends Error {
  readonly name = "AdsApiError";
  constructor(
    readonly platform: Platform,
    readonly kind: AdsErrorKind,
    readonly code: string | null = null,
    readonly status: number | null = null,
    text?: string,
  ) {
    const safe = safeCode(code);
    super(`${PLATFORM_LABEL[platform]} ${text ?? TEXT[kind]}${safe ? ` (kod: ${safe})` : ""}`);
    this.code = safe;
  }
}

/** Kod alanına yalnızca kısa sayı veya BÜYÜK_HARFLİ sabit girebilir; başka her şey atılır. */
function safeCode(code: string | null): string | null {
  return code && (/^\d{1,8}([/.]\d{1,8})?$/.test(code) || /^[A-Z][A-Z_]{2,79}$/.test(code)) ? code : null;
}

/** forClient: yapılandırma hatalarında ayar adı ve teknik ayrıntı müşteriye gösterilmez. */
export const errorText = (e: unknown, forClient = false): string =>
  e instanceof AdsApiError ? (forClient && e.kind === "config" ? `${PLATFORM_LABEL[e.platform]} bağlantısında sorun var. Yöneticinize bildirin.` : e.message) : "Beklenmeyen bir hata oluştu. Sorun sürerse yöneticinize bildirin.";

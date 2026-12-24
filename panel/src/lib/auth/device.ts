import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { randomToken, sha256 } from "@/lib/crypto";

/**
 * Tanınan cihaz çerezi: daha önce başarıyla giriş yapılmış (veya mail bağlantısıyla şifre yenilenmiş) tarayıcı,
 * kendi deneme hakkını kullanır. Böylece başkası bir ID'ye sürekli yanlış şifre deneyerek müşteriyi kilitleyemez.
 * Oturum yetkisi vermez; şifre yine gerekir.
 */
export const DEVICE_DAYS = 180;
export const deviceCookieName = (loginId: string) => `cihaz_${sha256(loginId).slice(0, 12)}`;

function mac(loginId: string, nonce: string): Buffer | null {
  const secret = process.env.ENCRYPTION_KEY;
  if (!secret) return null;
  return createHmac("sha256", `cihaz-cerezi:${secret}`).update(`${loginId}\n${nonce}`).digest();
}

export function makeDeviceValue(loginId: string): string | null {
  const nonce = randomToken();
  const m = mac(loginId, nonce);
  return m && `${nonce}.${m.toString("base64url")}`;
}

/** Geçerliyse sayaç anahtarı olarak kullanılacak cihaz kimliği, değilse null. */
export function readDeviceValue(loginId: string, value: string | undefined): string | null {
  const [nonce, given, extra] = (value ?? "").split(".");
  if (!nonce || !given || extra !== undefined) return null;
  const expected = mac(loginId, nonce);
  const g = Buffer.from(given, "base64url");
  return expected && g.length === expected.length && timingSafeEqual(g, expected) ? nonce : null;
}

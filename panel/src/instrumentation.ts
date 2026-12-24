/** Eksik ayarla açılan canlı sunucu sessizce yanlış çalışmasın; ilk istekte değil açılışta dursun. */
export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  const required = ["APP_URL", "ENCRYPTION_KEY", ...(process.env.ALLOW_EMBEDDED_DB === "true" ? [] : ["DATABASE_URL"])];
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length) throw new Error(`Eksik ortam değişkenleri: ${missing.join(", ")}. Açıklamalar .env.example dosyasında.`);
}

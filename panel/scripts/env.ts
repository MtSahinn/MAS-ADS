import { existsSync, readFileSync } from "node:fs";
import { connect } from "node:net";
import { loadEnvConfig } from "@next/env";

/**
 * Ayarları uygulamanın okuduğu .env dosyalarından yükler. Canlı sunucuda NODE_ENV=production ile çalıştırılmalıdır;
 * unutulursa ve .env.production gerçek bir veritabanı gösteriyorsa yanlış (gömülü) veritabanına yazmak yerine durur.
 */
export function loadEnv(): void {
  const production = process.env.NODE_ENV === "production";
  loadEnvConfig(process.cwd(), !production, { info: () => {}, error: console.error });
  if (process.env.DATABASE_URL) return;
  for (const f of [".env.production.local", ".env.production"]) {
    if (existsSync(f) && /^\s*(export\s+)?DATABASE_URL\s*=\s*\S/m.test(readFileSync(f, "utf8"))) {
      throw new Error(`${f} içinde DATABASE_URL var ama canlı ayarlar yüklenmedi. NODE_ENV=production ile yeniden çalıştırın.`);
    }
  }
}

/** Şifre göstermeden hedef veritabanı. */
export function databaseLabel(): string {
  const url = process.env.DATABASE_URL;
  if (!url) return "yerel gömülü veritabanı";
  try { const u = new URL(url); return `PostgreSQL ${u.host}${u.pathname}`; } catch { return "PostgreSQL"; }
}

/** Gömülü veritabanını aynı anda tek süreç açabilir; uygulama çalışırken açmak dosyaları bozabilir. */
export async function assertEmbeddedDbFree(appUrl: string): Promise<void> {
  if (process.env.DATABASE_URL) return;
  const url = new URL(appUrl);
  const running = await new Promise<boolean>((resolve) => {
    const s = connect({ host: url.hostname, port: Number(url.port) || (url.protocol === "https:" ? 443 : 80), timeout: 1500 });
    const end = (v: boolean) => { s.destroy(); resolve(v); };
    s.once("connect", () => end(true)).once("error", () => end(false)).once("timeout", () => end(false));
  });
  if (running) throw new Error("Uygulama çalışıyor. Gömülü veritabanı için önce uygulamayı durdurun, sonra komutu yeniden çalıştırın.");
}

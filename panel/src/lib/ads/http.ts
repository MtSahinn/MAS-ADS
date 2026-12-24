import type { Platform } from "@/lib/db/schema";
import { AdsApiError } from "./errors";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
export type HttpDeps = { fetch?: FetchLike; sleep?: (ms: number) => Promise<void>; timeoutMs?: number };

export type JsonRequest = {
  platform: Platform;
  url: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  /** read: 429/5xx/ağ hatasında yeniden denenir. write: ASLA yeniden denenmez (çift değişiklik riski). */
  mode: "read" | "write";
  /** Yanıt hata ise AdsApiError döndürür, başarılıysa null. */
  toError: (status: number, body: unknown) => AdsApiError | null;
};

const ATTEMPTS = 4;
const RETRYABLE = new Set(["rate", "temporary"]);
const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function requestJson(req: JsonRequest, deps: HttpDeps = {}): Promise<unknown> {
  const doFetch: FetchLike = deps.fetch ?? ((u, i) => globalThis.fetch(u, i));
  const sleep = deps.sleep ?? defaultSleep;
  for (let attempt = 1; ; attempt++) {
    let error: AdsApiError;
    let retryAfter = 0;
    try {
      const res = await doFetch(req.url, {
        method: req.method ?? "GET", headers: req.headers, body: req.body, cache: "no-store",
        // Yönlendirme izlenirse özel başlıktaki token başka bir sunucuya gidebilir.
        redirect: "error",
        signal: AbortSignal.timeout(deps.timeoutMs ?? 60_000),
      });
      const text = await res.text();
      let body: unknown;
      let parsed = true;
      try { body = JSON.parse(text); } catch { parsed = false; }
      const found = req.toError(res.status, body);
      if (!found && res.ok && parsed) return body;
      error = found ?? new AdsApiError(req.platform, res.ok ? "unexpected" : kindOfStatus(res.status), null, res.status);
      // Yazmada sunucu hatası: işlem yarıda kalmış ya da uygulanmış olabilir.
      if (req.mode === "write" && (error.kind === "temporary" || (res.ok && !parsed))) error = new AdsApiError(req.platform, "uncertain", error.code, res.status);
      retryAfter = Math.min(Number(res.headers.get("retry-after")) || 0, 30) * 1000;
    } catch {
      // Ağ hatası/zaman aşımı. Özgün hata URL içerebilir; bilerek taşınmaz.
      error = new AdsApiError(req.platform, req.mode === "write" ? "uncertain" : "temporary");
    }
    if (req.mode === "write" || !RETRYABLE.has(error.kind) || attempt >= ATTEMPTS) throw error;
    await sleep(Math.max(retryAfter, 500 * 2 ** (attempt - 1) + Math.floor(Math.random() * 250)));
  }
}

export function kindOfStatus(status: number) {
  if (status === 401) return "auth" as const;
  if (status === 403) return "permission" as const;
  if (status === 429) return "rate" as const;
  if (status >= 500) return "temporary" as const;
  return "invalid" as const;
}

export const withQuery = (url: string, params: Record<string, string | undefined>) => {
  const u = new URL(url);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.set(k, v);
  return u.toString();
};

/** Girişte ve kayıtta aynı kural: Türkçe klavyeden gelen i/ı/İ harfleri I olur. */
export function normalizeLoginId(raw: string): string {
  return raw.trim().toLocaleUpperCase("en-US").replace(/\u0130/g, "I").replace(/\u0307/g, "");
}
export const LOGIN_ID_PATTERN = /^[A-Z0-9][A-Z0-9._-]{2,31}$/;
export const LOGIN_ID_RULE = "3–32 karakter; harf (Türkçe karakter olmadan), rakam, nokta, tire ve alt çizgi.";

/** Kullanılan ID'lere göre sıradaki MUS numarası (ilk: MUS-1001). */
export function nextLoginId(existing: string[]): string {
  const max = existing.reduce((m, id) => Math.max(m, Number(/^MUS-(\d{1,9})$/.exec(id)?.[1] ?? 0)), 1000);
  return `MUS-${max + 1}`;
}

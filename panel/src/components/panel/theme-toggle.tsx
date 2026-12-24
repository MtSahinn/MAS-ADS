"use client";
import { useSyncExternalStore } from "react";
import { parseTheme, THEME_COOKIE, type Theme } from "@/lib/theme";

const read = (): Theme => parseTheme(document.documentElement.dataset.tema);
function subscribe(onChange: () => void) {
  const o = new MutationObserver(onChange);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-tema"] });
  return () => o.disconnect();
}
/** Geçerli tema; tek kaynak <html data-tema>. */
export const useTheme = (): Theme => useSyncExternalStore(subscribe, read, () => "gece");

function switchTheme() {
  const root = document.documentElement, next: Theme = read() === "gunduz" ? "gece" : "gunduz";
  root.dataset.temaGecis = "";
  root.dataset.tema = next;
  document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
  // Yeni renkler bir kare çizildikten sonra geçişler geri açılır.
  requestAnimationFrame(() => requestAnimationFrame(() => { delete root.dataset.temaGecis; }));
}

export function ThemeToggle() {
  const day = useTheme() === "gunduz";
  return (
    <button type="button" role="switch" aria-checked={day} aria-label="Gündüz görünümü" title={day ? "Gece görünümüne geç" : "Gündüz görünümüne geç"} onClick={switchTheme}
      className="inline-grid size-10 shrink-0 place-items-center rounded-md text-soluk transition-colors duration-150 hover:text-murekkep">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <g className="gunduz:hidden"><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></g>
        <path className="hidden gunduz:block" d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7Z" />
      </svg>
    </button>
  );
}

import "server-only";

export const APP_URL = () => {
  const url = process.env.APP_URL;
  if (!url && process.env.NODE_ENV === "production") throw new Error("Canlı ortamda APP_URL zorunludur.");
  return (url || "http://localhost:3100").replace(/\/$/, "");
};
/** Güvenlik kilidi: "true" olmadıkça gerçek (live) reklam hesaplarına hiçbir değişiklik gönderilmez. */
export const LIVE_WRITES_ENABLED = () => process.env.LIVE_WRITES_ENABLED === "true";
export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME ?? "Reklam Paneli";

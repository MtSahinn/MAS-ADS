export type Theme = "gece" | "gunduz";
export const THEME_COOKIE = "tema";
/** Çerez yoksa veya değeri tanınmıyorsa gece. */
export const parseTheme = (value: string | undefined): Theme => (value === "gunduz" ? "gunduz" : "gece");

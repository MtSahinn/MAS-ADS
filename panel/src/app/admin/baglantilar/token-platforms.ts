/** Token ya da anahtar yapıştırılarak bağlanan platformlar. */
export const TOKEN_PLATFORMS = ["linkedin", "ai", "meta"] as const;
export type TokenPlatform = (typeof TOKEN_PLATFORMS)[number];
export const isTokenPlatform = (v: unknown): v is TokenPlatform => (TOKEN_PLATFORMS as readonly unknown[]).includes(v);

import "server-only";
import { randomBytes, randomInt, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

export const MIN_PASSWORD = 10;
export const MAX_PASSWORD = 200;

// 32 MB bellek, OWASP'ın önerdiği eşdeğer ayarlardan. Eşzamanlı girişlerde belleği tüketmez.
const PARAMS = { N: 2 ** 15, r: 8, p: 3 };
const KEY_LENGTH = 32;

function derive(password: string, salt: Buffer, length: number, o: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, length, { ...o, maxmem: 256 * 1024 * 1024 }, (e, key) => (e ? reject(e) : resolve(key))));
}

/** Biçim: scrypt$N$r$p$tuz$özet. Ayarlar özetin içindedir; ileride güçlendirilince eski şifreler çalışmaya devam eder. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, KEY_LENGTH, PARAMS);
  return ["scrypt", PARAMS.N, PARAMS.r, PARAMS.p, salt.toString("base64url"), key.toString("base64url")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [kind, N, r, p, salt, hash] = stored.split("$");
  if (kind !== "scrypt" || !N || !r || !p || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  if (expected.length < 16) return false;
  try {
    const key = await derive(password, Buffer.from(salt, "base64url"), expected.length, { N: Number(N), r: Number(r), p: Number(p) });
    return timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}

let dummy: Promise<string> | undefined;
/** Olmayan ID'de de aynı süre harcansın diye gerçek ayarlarla sahte karşılaştırma. Daima false. */
export async function verifyAgainstDummy(password: string): Promise<false> {
  dummy ??= hashPassword(randomBytes(16).toString("hex"));
  await verifyPassword(password, await dummy);
  return false;
}

/** Rakam ve işaretler atıldıktan sonra yalnızca bunlardan biri kalıyorsa şifre tahmin listelerinin başındadır. */
const COMMON = new Set(["", "sifre", "sifrem", "parola", "password", "passwort", "pass", "admin", "yonetici", "musteri", "reklam", "panel", "reklampaneli", "qwerty", "qwertyuiop", "asdfghjkl", "asdfgh", "qweasdzxc", "abcdefghij", "abc", "abcdef", "welcome", "hosgeldin", "hosgeldiniz", "merhaba", "letmein", "iloveyou", "seniseviyorum", "galatasaray", "fenerbahce", "besiktas", "trabzonspor", "turkiye", "istanbul", "ankara", "izmir", "ataturk", "mustafakemal"]);
const core = (s: string) => s.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i").replace(/[^a-z]/g, "");

/** Uygun değilse Türkçe hata metni, uygunsa null. */
export function passwordProblem(password: string, loginId?: string): string | null {
  if (password.length < MIN_PASSWORD) return `Şifre en az ${MIN_PASSWORD} karakter olmalı.`;
  if (password.length > MAX_PASSWORD) return `Şifre en fazla ${MAX_PASSWORD} karakter olabilir.`;
  if (new Set(password).size < 5) return "Şifre çok basit; daha fazla farklı karakter kullanın.";
  if (/^[\x00-\x7fçğıöşüÇĞİÖŞÜ]*$/.test(password) && COMMON.has(core(password))) return "Bu şifre çok kolay tahmin edilir. Birkaç ilgisiz kelimeyi yan yana yazmayı deneyin.";
  if (loginId && password.toUpperCase().includes(loginId)) return "Şifre, giriş ID'nizi içeremez.";
  return null;
}

// Karıştırılan karakterler (0/o, 1/l/i) yok; telefonda okunup yazılabilir.
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export function generateTempPassword(): string {
  const group = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return [group(), group(), group(), group()].join("-");
}

"use server";

import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { newDemoExternalId } from "@/lib/ads/demo";
import { errorText } from "@/lib/ads/errors";
import { PLATFORM_LABEL, PLATFORMS } from "@/lib/ads/platforms";
import { adapterFor, adapterForCredential, noteCredentialResult, saveCredential } from "@/lib/ads/registry";
import { syncAccount } from "@/lib/ads/service";
import { audit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth/session";
import { getDb, t } from "@/lib/db";
import type { FormState } from "./action-form";

const PAGE = "/admin/baglantilar";
const uuid = (message: string) => z.guid(message);
const fail = (error: string): FormState => ({ ok: false, message: error });
const done = (message: string): FormState => { revalidatePath(PAGE); return { ok: true, message }; };
const parse = <S extends z.ZodType>(schema: S, form: FormData) => {
  const r = schema.safeParse(Object.fromEntries(form));
  return r.success ? { data: r.data as z.output<S> } : { error: r.error.issues[0]?.message ?? "Bilgiler geçersiz." };
};

const demoSchema = z.object({
  customerId: uuid("Müşteri seçin."),
  platform: z.enum(PLATFORMS as [string, ...string[]], "Platform seçin.").transform((p) => p as (typeof PLATFORMS)[number]),
  country: z.enum(["NL", "TR"], "Ülke seçin."),
});
export async function addDemoAccount(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const p = parse(demoSchema, form);
  if (!p.data) return fail(p.error);
  const db = await getDb();
  const [customer] = await db.select({ id: t.customers.id, name: t.customers.name }).from(t.customers).where(eq(t.customers.id, p.data.customerId));
  if (!customer) return fail("Müşteri bulunamadı.");
  const { country, ...data } = p.data;
  const local = country === "NL" ? { currency: "EUR", timezone: "Europe/Amsterdam" } : { currency: "TRY", timezone: "Europe/Istanbul" };
  const [account] = await db.insert(t.adAccounts).values({
    ...data, ...local, externalId: newDemoExternalId(p.data.platform, randomBytes(4).toString("hex")),
    name: `${customer.name} · ${PLATFORM_LABEL[p.data.platform]} (demo)`, source: "demo",
  }).returning({ id: t.adAccounts.id });
  await audit({ userId: user.id, customerId: customer.id, action: "account.link", target: account!.id, details: { platform: p.data.platform, source: "demo" } });
  const r = await syncAccount(account!.id);
  return r.ok ? done("Demo hesap eklendi ve örnek veriler yüklendi.") : fail(r.error);
}

/** LinkedIn token'ı üretildikten 60 gün sonra biter; tarih, süresi dolmadan panelde görünsün diye saklanır. */
const LINKEDIN_DAYS = 60;
const tokenSchema = z.object({
  platform: z.enum(["meta", "linkedin", "ai"], "Platform seçin."),
  label: z.string().trim().min(2, "Bağlantıya bir ad verin.").max(80, "Ad en fazla 80 karakter olabilir."),
  token: z.string().trim().min(20, "Token veya anahtar eksik görünüyor.").max(2048, "Token çok uzun.").regex(/^[\w|.~+/=-]+$/, "Token geçersiz karakter içeriyor."),
});
export async function addToken(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const p = parse(tokenSchema, form);
  if (!p.data) return fail(p.error);
  const { platform, label, token } = p.data;
  if (!process.env.ENCRYPTION_KEY) return fail("ENCRYPTION_KEY tanımlı değil; token güvenle saklanamaz.");
  const credential = platform === "meta" ? { accessToken: token, kind: "system" as const } : { accessToken: token };
  const method = platform === "meta" ? "system-token" : "token";
  try { await adapterFor(platform, credential).listAccounts(); } catch (e) {
    await audit({ userId: user.id, action: "connection.create", target: platform, details: { method }, success: false });
    return fail(errorText(e));
  }
  const id = await saveCredential(platform, label, credential, platform === "linkedin" ? new Date(Date.now() + LINKEDIN_DAYS * 86_400_000) : null);
  await audit({ userId: user.id, action: "connection.create", target: id, details: { platform, method } });
  return done("Doğrulandı ve şifreli kaydedildi. Hesapları atamak için bağlantının yanındaki “Hesapları listele” düğmesini kullanın.");
}

const linkSchema = z.object({
  credentialId: uuid("Bağlantı bulunamadı."),
  // ChatGPT Ads kimliği harf içerir (adacct_…). Biçim yalnızca ön elemedir; kimlik aşağıda platformun kendi listesinde aranır.
  externalId: z.string().regex(/^[\w-]{1,100}$/, "Hesap kimliği geçersiz."),
  customerId: uuid("Müşteri seçin."),
});
export async function linkAccount(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const p = parse(linkSchema, form);
  if (!p.data) return fail(p.error);
  const { credentialId, externalId, customerId } = p.data;
  const db = await getDb();
  const [customer] = await db.select({ id: t.customers.id }).from(t.customers).where(eq(t.customers.id, customerId));
  if (!customer) return fail("Müşteri bulunamadı.");

  // Ad ve para birimi formdan değil platformdan alınır.
  let platform: (typeof PLATFORMS)[number], remote;
  try {
    const adapter = await adapterForCredential(credentialId);
    platform = adapter.platform;
    remote = (await adapter.listAccounts()).find((a) => a.externalId === externalId);
  } catch (e) {
    await noteCredentialResult(credentialId, e);
    return fail(errorText(e));
  }
  if (!remote) return fail("Bu hesaba bağlantı üzerinden erişilemiyor.");
  if (!/^[A-Z]{3}$/.test(remote.currency)) return fail("Hesabın para birimi okunamadı.");

  const values = { name: remote.name, currency: remote.currency, timezone: remote.timezone, credentialId };
  // Başka müşteriye bağlı hesap burada taşınmaz; koşul, iki eşzamanlı istekte de geçerlidir.
  const [account] = await db.insert(t.adAccounts).values({ ...values, customerId, platform, externalId, source: "live" })
    .onConflictDoUpdate({ target: [t.adAccounts.platform, t.adAccounts.externalId], set: values, setWhere: and(eq(t.adAccounts.customerId, customerId), eq(t.adAccounts.source, "live")) })
    .returning({ id: t.adAccounts.id });
  if (!account) return fail("Bu hesap başka bir müşteriye bağlı. Önce o bağlantıyı kaldırın.");
  await audit({ userId: user.id, customerId, action: "account.link", target: account.id, details: { platform, externalId, source: "live" } });
  after(() => syncAccount(account.id));
  return done("Hesap bağlandı. İlk veriler arka planda çekiliyor; birkaç dakika sonra sayfayı yenileyin.");
}

const idSchema = z.object({ id: uuid("Kayıt bulunamadı.") });
export async function syncNow(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const p = parse(idSchema, form);
  if (!p.data) return fail(p.error);
  const db = await getDb();
  const [account] = await db.select({ customerId: t.adAccounts.customerId }).from(t.adAccounts).where(eq(t.adAccounts.id, p.data.id));
  if (!account) return fail("Reklam hesabı bulunamadı.");
  const r = await syncAccount(p.data.id);
  await audit({ userId: user.id, customerId: account.customerId, action: "account.sync", target: p.data.id, success: r.ok });
  revalidatePath(PAGE);
  return r.ok ? done("Veriler güncellendi.") : fail(r.error);
}

export async function unlinkAccount(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const p = parse(idSchema, form);
  if (!p.data) return fail(p.error);
  const db = await getDb();
  const [gone] = await db.delete(t.adAccounts).where(eq(t.adAccounts.id, p.data.id)).returning();
  if (!gone) return fail("Reklam hesabı bulunamadı.");
  await audit({ userId: user.id, customerId: gone.customerId, action: "account.unlink", target: gone.id, details: { platform: gone.platform, externalId: gone.externalId, name: gone.name } });
  return done("Hesabın bağlantısı kaldırıldı.");
}

export async function deleteConnection(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const p = parse(idSchema, form);
  if (!p.data) return fail(p.error);
  const db = await getDb();
  const [gone] = await db.delete(t.platformCredentials).where(eq(t.platformCredentials.id, p.data.id)).returning({ id: t.platformCredentials.id, platform: t.platformCredentials.platform, label: t.platformCredentials.label });
  if (!gone) return fail("Bağlantı bulunamadı.");
  await audit({ userId: user.id, action: "connection.delete", target: gone.id, details: { platform: gone.platform, label: gone.label } });
  return done("Bağlantı silindi.");
}

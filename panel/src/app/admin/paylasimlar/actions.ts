"use server";

import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { errorText } from "@/lib/ads/errors";
import { noteCredentialResult } from "@/lib/ads/registry";
import { audit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth/session";
import { getDb, t } from "@/lib/db";
import { newDemoSocialId } from "@/lib/social/demo";
import { NETWORK_LABEL } from "@/lib/social/networks";
import { readerForCredential, syncSocialAccount } from "@/lib/social/service";
import type { FormState } from "../baglantilar/action-form";

const PAGE = "/admin/paylasimlar";
const fail = (message: string): FormState => ({ ok: false, message });
const done = (message: string): FormState => { revalidatePath(PAGE); return { ok: true, message }; };
const parse = <S extends z.ZodType>(schema: S, form: FormData) => {
  const r = schema.safeParse(Object.fromEntries(form));
  return r.success ? { data: r.data as z.output<S> } : { error: r.error.issues[0]?.message ?? "Bilgiler geçersiz." };
};
const network = z.enum(["instagram", "facebook"], "Ağ seçin.");
const customerId = z.guid("Müşteri seçin.");
async function findCustomer(id: string) {
  const db = await getDb();
  return (await db.select({ id: t.customers.id, name: t.customers.name }).from(t.customers).where(eq(t.customers.id, id)))[0];
}

const demoSchema = z.object({ customerId, network });
export async function addDemoSocial(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const p = parse(demoSchema, form);
  if (!p.data) return fail(p.error);
  const customer = await findCustomer(p.data.customerId);
  if (!customer) return fail("Müşteri bulunamadı.");
  const db = await getDb();
  const [account] = await db.insert(t.socialAccounts).values({
    ...p.data, externalId: newDemoSocialId(p.data.network, randomBytes(4).toString("hex")), name: `${customer.name} · ${NETWORK_LABEL[p.data.network]} (demo)`, source: "demo",
  }).returning({ id: t.socialAccounts.id });
  await audit({ userId: user.id, customerId: customer.id, action: "social.link", target: account!.id, details: { network: p.data.network, source: "demo" } });
  const r = await syncSocialAccount(account!.id);
  return r.ok ? done("Demo hesap eklendi, örnek paylaşımlar yüklendi.") : fail(r.error);
}

const linkSchema = z.object({ credentialId: z.guid("Bağlantı bulunamadı."), network, externalId: z.string().regex(/^\d{1,25}$/, "Hesap kimliği geçersiz."), customerId });
export async function linkSocial(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const p = parse(linkSchema, form);
  if (!p.data) return fail(p.error);
  const { credentialId, externalId } = p.data;
  if (!(await findCustomer(p.data.customerId))) return fail("Müşteri bulunamadı.");

  // Ad formdan değil Meta'dan alınır; bağlantının erişemediği hesap eklenemez.
  let remote;
  try {
    remote = (await (await readerForCredential(credentialId)).listAccounts()).find((a) => a.network === p.data.network && a.externalId === externalId);
  } catch (e) {
    await noteCredentialResult(credentialId, e);
    return fail(errorText(e));
  }
  if (!remote) return fail("Bu sayfaya veya profile bağlantı üzerinden erişilemiyor.");

  const db = await getDb();
  const values = { name: remote.name, credentialId };
  // Başka müşteriye bağlı hesap burada taşınmaz; koşul, iki eşzamanlı istekte de geçerlidir.
  const [account] = await db.insert(t.socialAccounts).values({ ...values, customerId: p.data.customerId, network: p.data.network, externalId, source: "live" })
    .onConflictDoUpdate({ target: [t.socialAccounts.network, t.socialAccounts.externalId], set: values, setWhere: and(eq(t.socialAccounts.customerId, p.data.customerId), eq(t.socialAccounts.source, "live")) })
    .returning({ id: t.socialAccounts.id });
  if (!account) return fail("Bu hesap başka bir müşteriye bağlı. Önce oradan kaldırın.");
  await audit({ userId: user.id, customerId: p.data.customerId, action: "social.link", target: account.id, details: { network: p.data.network, externalId, source: "live" } });
  after(() => syncSocialAccount(account.id));
  return done("Hesap bağlandı. Paylaşımlar arka planda alınıyor; bir dakika sonra sayfayı yenileyin.");
}

const idSchema = z.object({ id: z.guid("Kayıt bulunamadı.") });
export async function syncSocialNow(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const p = parse(idSchema, form);
  if (!p.data) return fail(p.error);
  const db = await getDb();
  const [account] = await db.select({ customerId: t.socialAccounts.customerId }).from(t.socialAccounts).where(eq(t.socialAccounts.id, p.data.id));
  if (!account) return fail("Sayfa veya profil bulunamadı.");
  const r = await syncSocialAccount(p.data.id);
  await audit({ userId: user.id, customerId: account.customerId, action: "social.sync", target: p.data.id, success: r.ok });
  revalidatePath(PAGE);
  return r.ok ? done("Paylaşımlar güncellendi.") : fail(r.error);
}

export async function unlinkSocial(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const p = parse(idSchema, form);
  if (!p.data) return fail(p.error);
  const db = await getDb();
  const [gone] = await db.delete(t.socialAccounts).where(eq(t.socialAccounts.id, p.data.id)).returning();
  if (!gone) return fail("Sayfa veya profil bulunamadı.");
  await audit({ userId: user.id, customerId: gone.customerId, action: "social.unlink", target: gone.id, details: { network: gone.network, externalId: gone.externalId, name: gone.name } });
  return done("Hesap panelden kaldırıldı.");
}

import { parseArgs } from "node:util";
import { emailSchema } from "@/lib/auth/customers";
import { LOGIN_ID_PATTERN, LOGIN_ID_RULE, normalizeLoginId } from "@/lib/auth/login-id";
import { generateTempPassword, hashPassword } from "@/lib/auth/password";
import { audit } from "@/lib/audit";
import { getDb, t } from "@/lib/db";
import { APP_URL } from "@/lib/env";
import { assertEmbeddedDbFree, databaseLabel, loadEnv } from "./env";

async function main() {
  loadEnv();
  const { values } = parseArgs({ options: { id: { type: "string" }, email: { type: "string" }, name: { type: "string" } } });
  if (!values.id || !values.email) throw new Error('Kullanım: npm run admin:create -- --id ADMIN --email ad@alan.com --name "Ad Soyad"');
  const loginId = normalizeLoginId(values.id);
  if (!LOGIN_ID_PATTERN.test(loginId)) throw new Error(`Geçersiz ID. ${LOGIN_ID_RULE}`);
  const email = emailSchema.safeParse(values.email);
  if (!email.success) throw new Error("Geçerli bir e-posta adresi girin.");
  await assertEmbeddedDbFree(APP_URL());

  const db = await getDb();
  try {
    const password = generateTempPassword();
    const [user] = await db.insert(t.users).values({
      loginId, email: email.data, name: values.name?.trim() || loginId, role: "admin", customerId: null, passwordHash: await hashPassword(password), mustChangePassword: true,
    }).onConflictDoNothing({ target: t.users.loginId }).returning({ id: t.users.id });
    if (!user) throw new Error(`${loginId} zaten var. Şifreyi giriş sayfasındaki "Şifremi unuttum" ile yenileyin.`);
    await audit({ userId: user.id, action: "admin.create", target: loginId });
    console.log(`\nYönetici oluşturuldu.\n  Veritabanı   : ${databaseLabel()}\n  Giriş ID     : ${loginId}\n  Geçici şifre : ${password}\n  Giriş        : ${APP_URL()}/giris\n\nŞifre bir daha gösterilmez; ilk girişte değiştirilir.\n`);
  } finally {
    const client = (db as unknown as { $client: { end?: () => Promise<void>; close?: () => Promise<void> } }).$client;
    await (client.end ? client.end() : client.close?.());
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});

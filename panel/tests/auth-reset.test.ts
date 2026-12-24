import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { createCustomer, customerSchema, listCustomers, newCustomerSchema, resetCustomerPassword, setCustomerActive, suggestLoginId, updateCustomer } from "@/lib/auth/customers";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { changePassword, findResetUser, issueResetToken, mailWelcome, requestPasswordReset, RESET_RULES, resetPasswordWithToken } from "@/lib/auth/reset";
import { passwordProblem } from "@/lib/auth/password";
import { findSessionUser } from "@/lib/auth/session-store";
import { openSession } from "./helpers/session";
import { sha256 } from "@/lib/crypto";
import { t, type Db } from "@/lib/db";
import { escapeHtml, passwordResetMail } from "@/lib/mail/templates";
import { freshDb } from "./helpers/db";

const outbox = vi.hoisted(() => [] as { to: string; subject: string; html: string; text: string }[]);
vi.mock("@/lib/mail", () => ({ sendMail: async (m: (typeof outbox)[number]) => void outbox.push(m) }));

let db: Db;
let adminId: string;
let n = 0;
const NEW = "yepyeni-sifre-42";
const input = (over: Record<string, unknown> = {}) => newCustomerSchema.parse({ name: "Şişli Diş", email: `m${++n}@example.com`, canManage: false, maxDailyBudget: "", loginId: `T-${1000 + n}`, ...over });
async function make(over: Record<string, unknown> = {}) {
  const r = await createCustomer(adminId, input(over));
  if (!r.ok) throw new Error(r.error);
  return r;
}
const tokensIn = (text: string) => [...text.matchAll(/token=([\w-]+)/g)].map((m) => m[1]!);
const userRow = async (id: string) => (await db.select().from(t.users).where(eq(t.users.id, id)))[0]!;

beforeAll(async () => {
  process.env.APP_URL = "https://panel.example.com";
  db = await freshDb();
  const [a] = await db.insert(t.users).values({ loginId: "ADMIN", email: "admin@example.com", name: "Yönetici", role: "admin", passwordHash: await hashPassword("yonetici-sifre-1") }).returning();
  adminId = a!.id;
});
beforeEach(() => void outbox.splice(0));

describe("şifre sıfırlama", () => {
  test("token eşzamanlı kullanımda bir kez çalışır, oturumları kapatır", async () => {
    const { user } = await make();
    const session = await openSession(user.id);
    const token = await issueResetToken(user.id);
    // Sayfayı açmak (mail tarayıcısı) tokenı tüketmez.
    expect((await findResetUser(token))?.id).toBe(user.id);
    expect((await findResetUser(token))?.id).toBe(user.id);
    const passwords = [1, 2, 3, 4, 5].map((i) => `${NEW}-${i}`);
    const results = await Promise.all(passwords.map((p) => resetPasswordWithToken(token, p)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const row = await userRow(user.id);
    expect(await verifyPassword(passwords[results.findIndex((r) => r.ok)]!, row.passwordHash)).toBe(true);
    expect(row.mustChangePassword).toBe(false);
    expect(await findSessionUser(session.token)).toBeNull();
    expect(await resetPasswordWithToken(token, NEW)).toMatchObject({ ok: false, linkInvalid: true });
  });
  test("ham token saklanmaz; süresi dolan token geçersizdir; yenisini istemek eskisini iptal etmez; zayıf şifre tokenı tüketmez", async () => {
    const { user } = await make();
    const old = await issueResetToken(user.id);
    const token = await issueResetToken(user.id);
    expect(await findResetUser(old)).not.toBeNull(); // ID'yi bilen biri bağlantıyı iptal ettiremez
    const rows = await db.select().from(t.passwordResets).where(eq(t.passwordResets.userId, user.id));
    expect(rows.map((r) => r.tokenHash)).toEqual(expect.arrayContaining([sha256(old), sha256(token)]));
    expect(Math.round((rows[0]!.expiresAt.getTime() - Date.now()) / 60_000)).toBe(30);
    expect(await resetPasswordWithToken(token, "kisa")).toMatchObject({ ok: false });
    expect(await findResetUser(token)).not.toBeNull();
    await db.update(t.passwordResets).set({ expiresAt: new Date(Date.now() - 1) }).where(eq(t.passwordResets.userId, user.id));
    expect(await resetPasswordWithToken(token, NEW)).toMatchObject({ ok: false, linkInvalid: true });
  });
  test("aynı e-postadaki ID'lere tek mail ve ayrı bağlantı gider; pasif hesap listelenmez", async () => {
    const email = "ortak@example.com";
    const [a, b, off] = [await make({ email }), await make({ email }), await make({ email })];
    await setCustomerActive(adminId, off.customer.id, false);
    await requestPasswordReset(" Ortak@Example.com ", null);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.to).toBe(email);
    expect(outbox[0]!.text).toContain("https://panel.example.com/sifre-sifirla/yeni?token=");
    expect(outbox[0]!.text).not.toContain(off.user.loginId);
    const owners = await Promise.all(tokensIn(outbox[0]!.text).map(async (tk) => (await findResetUser(tk))?.id));
    expect(owners.sort()).toEqual([a.user.id, b.user.id].sort());
    outbox.splice(0);
    await requestPasswordReset(a.user.loginId.toLowerCase(), null);
    expect(tokensIn(outbox[0]!.text)).toHaveLength(1);
  });
  test("bilinmeyen hesap mail üretmez; istek sayısı sınırlıdır", async () => {
    await requestPasswordReset("yok@example.com", null);
    await requestPasswordReset("YOK-9999", null);
    expect(outbox).toHaveLength(0);
    const { user } = await make();
    for (let i = 0; i < RESET_RULES.target.limit + 3; i++) await requestPasswordReset(user.loginId, null);
    expect(outbox).toHaveLength(RESET_RULES.target.limit);
  });
});

test("şifre değiştirme mevcut şifreyi ister, oturumları ve bekleyen bağlantıyı iptal eder", async () => {
  const { user, password } = await make();
  const session = await openSession(user.id);
  const token = await issueResetToken(user.id);
  expect(await changePassword(user.id, "yanlis-sifre-1", NEW)).toMatchObject({ ok: false });
  expect(await changePassword(user.id, password, password)).toMatchObject({ ok: false });
  expect(await findSessionUser(session.token)).not.toBeNull();
  expect((await changePassword(user.id, password, NEW)).ok).toBe(true);
  expect(await findSessionUser(session.token)).toBeNull();
  expect(await findResetUser(token)).toBeNull();
  expect((await userRow(user.id)).mustChangePassword).toBe(false);
});

describe("müşteri yönetimi", () => {
  test("ID benzersizdir ve çakışmada yarım kayıt kalmaz; öneri sıradakidir", async () => {
    expect(await suggestLoginId()).toBe("MUS-1001");
    await make({ loginId: "mus-1001" });
    expect(await suggestLoginId()).toBe("MUS-1002");
    const before = (await db.select().from(t.customers)).length;
    expect(await createCustomer(adminId, input({ loginId: "MUS-1001" }))).toMatchObject({ ok: false });
    expect((await db.select().from(t.customers)).length).toBe(before);
  });
  test("girdi denetimi", () => {
    const base = { name: "Ad", email: "a@b.co", canManage: true, maxDailyBudget: "1.500" };
    expect(customerSchema.parse(base).maxDailyBudget).toBe(1_500_000_000);
    expect(customerSchema.parse({ ...base, maxDailyBudget: "" }).maxDailyBudget).toBeNull();
    for (const bad of [{ email: "a@b.co, c@d.co" }, { maxDailyBudget: "0" }, { name: " " }]) expect(customerSchema.safeParse({ ...base, ...bad }).success).toBe(false);
  });
  test("pasife alma ve şifre yenileme oturumu ve eski şifreyi geçersiz kılar", async () => {
    const c = await make();
    let s = await openSession(c.user.id);
    await setCustomerActive(adminId, c.customer.id, false);
    await setCustomerActive(adminId, c.customer.id, true);
    expect(await findSessionUser(s.token)).toBeNull();
    s = await openSession(c.user.id);
    const next = (await resetCustomerPassword(adminId, c.customer.id))!;
    expect(await findSessionUser(s.token)).toBeNull();
    const row = await userRow(c.user.id);
    expect(row.mustChangePassword).toBe(true);
    expect(await verifyPassword(next.password, row.passwordHash)).toBe(true);
    expect(await verifyPassword(c.password, row.passwordHash)).toBe(false);
  });
  test("e-posta değişince eski adrese giden bağlantı çalışmaz", async () => {
    const c = await make();
    const token = await issueResetToken(c.user.id);
    await updateCustomer(adminId, c.customer.id, customerSchema.parse({ name: "Yeni Ad", email: "yeni@example.com", canManage: true, maxDailyBudget: "100" }));
    expect(await findResetUser(token)).toBeNull();
    expect((await userRow(c.user.id)).email).toBe("yeni@example.com");
  });
  test("arama Türkçe karaktere takılmaz", async () => {
    const c = await make({ name: "Işık İnşaat" });
    for (const q of ["ışık", "isik", "INSAAT", c.user.loginId.toLowerCase()]) expect((await listCustomers(q)).map((r) => r.id)).toContain(c.customer.id);
    expect((await listCustomers("isik", "pasif")).map((r) => r.id)).not.toContain(c.customer.id);
  });
  test("işlem kaydında ve hoş geldiniz mailinde şifre yoktur", async () => {
    const c = await make();
    const reset = (await resetCustomerPassword(adminId, c.customer.id))!;
    await mailWelcome(c.user);
    const log = JSON.stringify(await db.select().from(t.auditLog));
    for (const secret of [c.password, reset.password, c.user.email, ...tokensIn(outbox[0]!.text)]) expect(log).not.toContain(secret);
    expect(outbox[0]!.html + outbox[0]!.text).not.toContain(reset.password);
    expect(outbox[0]!.text).toContain(c.user.loginId);
  });
});

test("mail şablonu HTML'i kaçışlar", () => {
  expect(escapeHtml(`<img src="x" onerror='a'>&`)).toBe("&lt;img src=&quot;x&quot; onerror=&#39;a&#39;&gt;&amp;");
  expect(passwordResetMail([{ loginId: "<b>X</b>", link: "https://a/?x=1&y=2" }], 30).html).not.toContain("<b>X</b>");
});

test("bir bağlantı kullanılınca kullanıcının diğer bağlantıları da geçersiz olur", async () => {
  const { user } = await make();
  const [a, b] = [await issueResetToken(user.id), await issueResetToken(user.id)];
  const results = await Promise.all([resetPasswordWithToken(a, NEW), resetPasswordWithToken(b, NEW + "x")]);
  expect(results.filter((r) => r.ok)).toHaveLength(1);
  expect(await findResetUser(a)).toBeNull();
  expect(await findResetUser(b)).toBeNull();
});

test("kolay tahmin edilen şifreler reddedilir, parola cümleleri kabul edilir", () => {
  for (const bad of ["1234567890", "Sifre123456", "Şifre-2026!", "password1234", "Galatasaray1905", "qwertyuiop"]) expect(passwordProblem(bad), bad).not.toBeNull();
  for (const good of ["yagmur-kitap-42", "mavi masa lamba", "密码安全管理员测试号一二"]) expect(passwordProblem(good), good).toBeNull();
});

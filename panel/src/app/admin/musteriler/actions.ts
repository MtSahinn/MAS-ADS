"use server";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import type { ZodError } from "zod";
import { createCustomer, customerSchema, getCustomer, getCustomerLogin, newCustomerSchema, resetCustomerPassword, setCustomerActive, updateCustomer } from "@/lib/auth/customers";
import { logMailError, mailResetLinks, mailWelcome } from "@/lib/auth/reset";
import { requireAdmin } from "@/lib/auth/session";
import { mailIsLocal } from "@/lib/mail";
import { isUuid } from "@/lib/auth/session-store";

export type CustomerValues = { name: string; email: string; canManage: boolean; maxDailyBudget: string; budgetCurrency: string; loginId: string };
export type CustomerFormState = {
  error?: string; saved?: boolean; fields?: Partial<Record<keyof CustomerValues, string>>; values?: CustomerValues;
  created?: { customerId: string; name: string; loginId: string; password: string; mail: "sent" | "local" | "failed" | "off" };
};
export type SimpleState = { error?: string; done?: string; credentials?: { loginId: string; password: string } };

const text = (f: FormData, k: string) => { const v = f.get(k); return typeof v === "string" ? v.slice(0, 500) : ""; };
const read = (f: FormData): CustomerValues => ({
  name: text(f, "name"), email: text(f, "email"), canManage: f.get("canManage") === "on", maxDailyBudget: text(f, "maxDailyBudget"), budgetCurrency: text(f, "budgetCurrency"), loginId: text(f, "loginId"),
});
function fieldErrors(e: ZodError): CustomerFormState["fields"] {
  const out: Record<string, string> = {};
  for (const i of e.issues) out[String(i.path[0])] ??= i.message;
  return out;
}
const refresh = (id: string) => { revalidatePath("/admin/musteriler"); revalidatePath(`/admin/musteriler/${id}`); };

export async function createCustomerAction(_prev: CustomerFormState, form: FormData): Promise<CustomerFormState> {
  const admin = await requireAdmin();
  const values = read(form);
  const parsed = newCustomerSchema.safeParse(values);
  if (!parsed.success) return { error: "İşaretli alanları düzeltin.", fields: fieldErrors(parsed.error), values };
  const result = await createCustomer(admin.id, parsed.data);
  if (!result.ok) return { error: "İşaretli alanları düzeltin.", fields: { loginId: result.error }, values };
  let mail: "sent" | "local" | "failed" | "off" = "off";
  if (form.get("welcome") === "on") {
    try { await mailWelcome(result.user); mail = mailIsLocal() ? "local" : "sent"; } catch (e) { logMailError(e); mail = "failed"; }
  }
  revalidatePath("/admin/musteriler");
  return { created: { customerId: result.customer.id, name: result.customer.name, loginId: result.user.loginId, password: result.password, mail } };
}

export async function updateCustomerAction(customerId: string, _prev: CustomerFormState, form: FormData): Promise<CustomerFormState> {
  const admin = await requireAdmin();
  if (!isUuid(customerId)) notFound();
  const values = read(form);
  const parsed = customerSchema.safeParse(values);
  if (!parsed.success) return { error: "İşaretli alanları düzeltin.", fields: fieldErrors(parsed.error), values };
  if (!(await updateCustomer(admin.id, customerId, parsed.data))) notFound();
  refresh(customerId);
  return { saved: true };
}

export async function setActiveAction(customerId: string, active: boolean, _prev: SimpleState): Promise<SimpleState> {
  const admin = await requireAdmin();
  if (!isUuid(customerId) || typeof active !== "boolean") notFound();
  if (!(await setCustomerActive(admin.id, customerId, active))) notFound();
  refresh(customerId);
  return { done: active ? "Müşteri etkinleştirildi." : "Müşteri pasife alındı ve oturumları kapatıldı." };
}

export async function resetPasswordAction(customerId: string, _prev: SimpleState): Promise<SimpleState> {
  const admin = await requireAdmin();
  if (!isUuid(customerId)) notFound();
  const credentials = await resetCustomerPassword(admin.id, customerId);
  if (!credentials) return { error: "Bu müşterinin giriş hesabı yok." };
  refresh(customerId);
  return { credentials };
}

export async function sendResetMailAction(customerId: string, _prev: SimpleState): Promise<SimpleState> {
  const admin = await requireAdmin();
  if (!isUuid(customerId)) notFound();
  const [customer, login] = await Promise.all([getCustomer(customerId), getCustomerLogin(customerId)]);
  if (!customer || !login) return { error: "Bu müşterinin giriş hesabı yok." };
  if (!customer.active || !login.active) return { error: "Müşteri pasif. Önce etkinleştirin." };
  try {
    await mailResetLinks([login], admin.id);
  } catch (e) {
    logMailError(e);
    return { error: "E-posta gönderilemedi. SMTP ayarlarını denetleyin." };
  } finally {
    refresh(customerId);
  }
  if (mailIsLocal()) return { done: "SMTP ayarlı değil: e-posta gönderilmedi, .data/outbox klasörüne yazıldı." };
  return { done: `Sıfırlama bağlantısı ${login.email} adresine gönderildi.` };
}

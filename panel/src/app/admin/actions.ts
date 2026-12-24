"use server";
import { cookies } from "next/headers";
import { requireAdmin } from "@/lib/auth/session";
import { CUSTOMER_COOKIE, getCustomerChoice, pickCustomer } from "@/lib/customer-choice";

/** Çerez değişince Next.js açık sayfayı ve üst çubuğu yeni seçimle yeniden oluşturur. */
export async function chooseCustomerAction(id: string | null): Promise<void> {
  await requireAdmin();
  const customer = pickCustomer((await getCustomerChoice()).customers, id);
  if (id !== null && !customer) return;
  (await cookies()).set(CUSTOMER_COOKIE, customer?.id ?? "", {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/admin", maxAge: customer ? 31_536_000 : 0,
  });
}

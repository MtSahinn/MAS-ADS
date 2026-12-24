import "server-only";
import { asc } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";
import { z } from "zod";
import { getDb, t } from "@/lib/db";

export const CUSTOMER_COOKIE = "musteri";
export type ChoiceCustomer = { id: string; name: string };

/** Tanınmayan, hatalı veya silinmiş müşteri "Tüm müşteriler" (null) sayılır. */
export function pickCustomer(customers: ChoiceCustomer[], value: unknown): ChoiceCustomer | null {
  const id = z.guid().safeParse(value).data;
  return customers.find((c) => c.id === id) ?? null;
}

/**
 * Yöneticinin üst çubukta seçtiği müşteri. Yalnızca görünüm tercihidir, erişim hakkı vermez:
 * yönetici sayfaları requireAdmin'i ayrıca çağırır, müşteri sayfaları bu seçimi hiç okumaz.
 */
export const getCustomerChoice = cache(async () => {
  const db = await getDb();
  const customers = await db.select({ id: t.customers.id, name: t.customers.name }).from(t.customers).orderBy(asc(t.customers.name));
  return { customers, selected: pickCustomer(customers, (await cookies()).get(CUSTOMER_COOKIE)?.value) };
});

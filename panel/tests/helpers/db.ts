import { connectEmbedded, setDbForTests, t, type Db } from "@/lib/db";

/** Bellekte, migrasyonları uygulanmış temiz bir veritabanı açar ve getDb() olarak bağlar. */
export async function freshDb(): Promise<Db> {
  const db = await connectEmbedded();
  setDbForTests(db);
  return db;
}

export async function makeCustomer(db: Db, over: Partial<typeof t.customers.$inferInsert> = {}) {
  const [c] = await db.insert(t.customers).values({ name: "Test Müşteri", contactEmail: "musteri@example.com", ...over }).returning();
  return c!;
}

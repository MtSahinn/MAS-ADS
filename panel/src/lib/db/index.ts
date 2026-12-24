import "server-only";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export * as t from "./schema";

const MIGRATIONS = path.join(process.cwd(), "drizzle");
const store = globalThis as unknown as { __adsDb?: Promise<Db> };

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const [{ drizzle }, { migrate }, { Pool }] = await Promise.all([
      import("drizzle-orm/node-postgres"), import("drizzle-orm/node-postgres/migrator"), import("pg"),
    ]);
    const pool = new Pool({ connectionString: url });
    // Aynı anda açılan birden çok sunucu migrasyonu çakıştırmasın: kilidi alan uygular, diğerleri bekler.
    const client = await pool.connect();
    try {
      await client.query("select pg_advisory_lock(727401)");
      await migrate(drizzle(client, { schema }), { migrationsFolder: MIGRATIONS });
    } finally {
      await client.query("select pg_advisory_unlock(727401)").catch(() => {});
      client.release();
    }
    return drizzle(pool, { schema });
  }
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_EMBEDDED_DB !== "true") {
    throw new Error("Canlı ortamda DATABASE_URL zorunludur.");
  }
  // Yerel geliştirme: kurulum gerektirmeyen gömülü PostgreSQL. Aynı anda tek süreç açabilir.
  const dir = process.env.PGLITE_DIR ?? path.join(process.cwd(), ".data", "pg");
  return connectEmbedded(dir);
}

export async function connectEmbedded(dir?: string): Promise<Db> {
  const [{ drizzle }, { migrate }, { PGlite }, fs] = await Promise.all([
    import("drizzle-orm/pglite"), import("drizzle-orm/pglite/migrator"), import("@electric-sql/pglite"), import("node:fs"),
  ]);
  if (dir) fs.mkdirSync(path.dirname(dir), { recursive: true });
  const db = drizzle(dir ? new PGlite(dir) : new PGlite(), { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return db as unknown as Db;
}

export function getDb(): Promise<Db> {
  if (!store.__adsDb) {
    store.__adsDb = connect().catch((e) => { store.__adsDb = undefined; throw e; });
  }
  return store.__adsDb;
}

/** Yalnızca testler için. */
export function setDbForTests(db: Db | undefined) {
  store.__adsDb = db ? Promise.resolve(db) : undefined;
}

import "server-only";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export * as t from "./schema";

const MIGRATIONS = path.join(process.cwd(), "drizzle");
const store = globalThis as unknown as { __adsDb?: Promise<Db> };
/** Geliştirme sunucusu açıkken şema değişirse bu modül yeniden yüklenir; açık bağlantıya yeni göçler bir kez uygulanır. */
let upToDate = false;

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

async function reapply(open: Promise<Db>): Promise<Db> {
  const db = await open;
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  await migrate(db as unknown as Parameters<typeof migrate>[0], { migrationsFolder: MIGRATIONS });
  return db;
}

export function getDb(): Promise<Db> {
  if (!store.__adsDb) {
    store.__adsDb = connect().catch((e) => { store.__adsDb = undefined; throw e; });
  } else if (!upToDate && process.env.NODE_ENV === "development" && !process.env.DATABASE_URL) {
    const open = store.__adsDb;
    store.__adsDb = reapply(open).catch((e) => { store.__adsDb = open; upToDate = false; throw e; });
  }
  upToDate = true;
  return store.__adsDb;
}

/** Yalnızca testler için. */
export function setDbForTests(db: Db | undefined) {
  store.__adsDb = db ? Promise.resolve(db) : undefined;
}

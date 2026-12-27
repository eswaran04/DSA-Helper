import type { Db } from "./store";
import * as schema from "./schema";

const holder = globalThis as unknown as { trackerDb?: Promise<Db> };

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const [{ Pool }, { drizzle }, { attachDatabasePool }] = await Promise.all([
      import("pg"), import("drizzle-orm/node-postgres"), import("@vercel/functions"),
    ]);
    const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 5000 });
    pool.on("error", (e) => console.error("Idle database connection failed", e.message));
    // Closes idle connections before Vercel suspends the function.
    attachDatabasePool(pool);
    return drizzle({ client: pool, schema }) as unknown as Db;
  }
  // Without this check a missing setting would silently lose data on Vercel.
  if (process.env.VERCEL) throw new Error("DATABASE_URL is not set. Connect a Neon database to this project.");

  const [{ PGlite }, { drizzle }, { migrate }, { mkdirSync }] = await Promise.all([
    import("@electric-sql/pglite"), import("drizzle-orm/pglite"), import("drizzle-orm/pglite/migrator"), import("node:fs"),
  ]);
  const dir = process.env.LOCAL_DB_DIR ?? ".data/db";
  mkdirSync(dir, { recursive: true });
  const db = drizzle(new PGlite(dir), { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return db as unknown as Db;
}

/** One shared connection. A failed connect is retried on the next call. */
export function getDb(): Promise<Db> {
  holder.trackerDb ??= connect().catch((e) => {
    holder.trackerDb = undefined;
    throw e;
  });
  return holder.trackerDb;
}

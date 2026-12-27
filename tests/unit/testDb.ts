import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/db/schema";
import type { Db } from "@/db/store";

let shared: Promise<Db> | undefined;

async function create(): Promise<Db> {
  const local = drizzle(new PGlite(), { schema });
  await migrate(local, { migrationsFolder: "drizzle" });
  return local as unknown as Db;
}

/** An empty database. Starting Postgres is slow, so each test file keeps one and clears it. */
export async function emptyDb(): Promise<Db> {
  const db = await (shared ??= create());
  await db.execute(sql`truncate settings, problems, attempts, sessions, daily_choices, push_subscriptions, push_log, login_attempts restart identity cascade`);
  return db;
}

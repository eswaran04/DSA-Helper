import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/db/schema";
import * as store from "@/db/store";
import type { Db } from "@/db/store";
import type { ImportRow } from "@/lib/import/parse";

let shared: Promise<Db> | undefined;

async function create(): Promise<Db> {
  const local = drizzle(new PGlite(), { schema });
  await migrate(local, { migrationsFolder: "drizzle" });
  return local as unknown as Db;
}

/** An empty database. Starting Postgres is slow, so each test file keeps one and clears it. */
export async function emptyDb({ claimed = true } = {}): Promise<Db> {
  const db = await (shared ??= create());
  await db.execute(sql`truncate users, app_settings restart identity cascade`);
  await db.execute(sql`insert into app_settings values (1, false)`);
  // Person 1 is the owner, as the migration leaves it. Person 2 is a member.
  await db.execute(sql`insert into users (is_owner, created_at) values (true, now())`);
  if (claimed) {
    await db.execute(sql`update users set google_sub = 'owner', email = 'owner@x.com' where id = 1`);
    await db.execute(sql`insert into users (google_sub, email, created_at) values ('member', 'member@x.com', now())`);
  }
  return db;
}

export const activeSheet = async (db: Db, user: number) => (await store.listSheets(db, user)).find((s) => s.active)?.id ?? null;

/** Where a list goes for someone who only ever has one sheet. */
const only = async (db: Db, user: number): Promise<store.Target> => {
  const sheet = await activeSheet(db, user);
  return sheet === null ? { name: "My plan", activate: true } : { sheet };
};
export const importList = async (db: Db, user: number, rows: ImportRow[]) => store.applyImport(db, user, rows, await only(db, user));
export const previewList = async (db: Db, user: number, rows: ImportRow[]) => store.previewImport(db, user, rows, await only(db, user));

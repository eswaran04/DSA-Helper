import { sql } from "drizzle-orm";
import type { Db } from "./store";

/** Holds one lock per person for the transaction, so two of their devices cannot interleave changes. */
export const lock = (tx: Db, user: number) => tx.execute(sql`select pg_advisory_xact_lock(4242, ${user}::int)`);

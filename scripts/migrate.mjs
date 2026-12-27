// Brings the hosted database up to date. Runs before each Vercel production build.
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

if (process.env.VERCEL && process.env.VERCEL_ENV !== "production") {
  console.log("Not a production build, so the database is left alone.");
  process.exit(0);
}
const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Connect a Neon database to this project first.");
  process.exit(1);
}
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await migrate(drizzle({ client }), { migrationsFolder: "drizzle" });
  console.log("Database is up to date.");
} finally {
  await client.end();
}

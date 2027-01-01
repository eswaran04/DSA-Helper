import pg from "pg";
import { DB_PORT } from "../../playwright.config";

/** Runs a query on the test database. */
export async function sql(text: string) {
  const client = new pg.Client({ connectionString: `postgres://postgres@127.0.0.1:${DB_PORT}/postgres` });
  await client.connect();
  try {
    return (await client.query(text)).rows;
  } finally {
    await client.end();
  }
}

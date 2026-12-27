// Starts a throwaway Postgres and a stand-in Google, brings the database up to date, then runs the built app against them.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import pg from "pg";
import { startFakeGoogle } from "./fakeGoogle.mjs";

const [port, dbPort] = process.argv.slice(2);
const connectionString = `postgres://postgres@127.0.0.1:${dbPort}/postgres`;

// Real Postgres, because PGlite shares one connection and mixes up queries that run at the same time.
const dir = mkdtempSync(join(tmpdir(), "tracker-e2e-"));
const made = spawnSync("initdb", ["-D", dir, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--no-sync"], { encoding: "utf8" });
if (made.status !== 0) {
  rmSync(dir, { recursive: true, force: true });
  console.error(made.error ? "Browser tests need Postgres on this computer (on a Mac: brew install postgresql)." : made.stderr);
  process.exit(1);
}
const settings = { port: dbPort, listen_addresses: "127.0.0.1", unix_socket_directories: "", fsync: "off", log_min_messages: "fatal" };
const database = spawn("postgres", ["-D", dir, ...Object.entries(settings).flatMap(([k, v]) => ["-c", `${k}=${v}`])], { stdio: "ignore" });
const databaseGone = new Promise((done) => database.on("exit", done));

let app;
let ending = false;
async function end(code) {
  if (ending) return;
  ending = true;
  app?.kill();
  database.kill("SIGINT");
  await databaseGone;
  rmSync(dir, { recursive: true, force: true });
  process.exit(code);
}
process.on("SIGTERM", () => end(0));
process.on("SIGINT", () => end(0));

async function databaseReady() {
  for (let i = 0; i < 100 && database.exitCode === null; i++) {
    const client = new pg.Client({ connectionString });
    try {
      await client.connect();
      await client.end();
      return true;
    } catch {
      await wait(100);
    }
  }
  return false;
}
if (!(await databaseReady())) {
  console.error(`The test database did not start. Is port ${dbPort} in use?`);
  await end(1);
}

const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret, TEST_OIDC_ISSUER } = process.env;
await startFakeGoogle(Number(new URL(TEST_OIDC_ISSUER).port), { clientId, clientSecret });

const env = { ...process.env, DATABASE_URL: connectionString };
if (spawnSync(process.execPath, ["scripts/migrate.mjs"], { env, stdio: "inherit" }).status !== 0) await end(1);

app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", port], { env, stdio: "inherit" });
app.on("exit", (c) => end(c ?? 0));

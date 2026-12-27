// Starts a throwaway Postgres, brings it up to date, then runs the built app against it.
import { spawn } from "node:child_process";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const [port, dbPort] = process.argv.slice(2);
const server = new PGLiteSocketServer({ db: await PGlite.create(), port: Number(dbPort), host: "127.0.0.1", maxConnections: 20 });
await server.start();

const env = { ...process.env, DATABASE_URL: `postgres://postgres:postgres@127.0.0.1:${dbPort}/postgres` };
const migrated = spawn(process.execPath, ["scripts/migrate.mjs"], { env, stdio: "inherit" });
const code = await new Promise((done) => migrated.on("exit", done));
if (code !== 0) process.exit(1);

const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", port], { env, stdio: "inherit" });
const stop = () => app.kill();
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
app.on("exit", (c) => process.exit(c ?? 0));

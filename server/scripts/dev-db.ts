import { resolve } from "node:path";
import { runMigrations } from "../src/db/migrate.js";
import { startLocalPostgres } from "./local-pg.js";
import { seedDemo } from "../src/db/seed.js";

/**
 * `npm run dev:db`: starts a local PostgreSQL (data in server/.pgdata), migrates and seeds it.
 * Port 54329 by default; 5433 sits in a range Windows often reserves for Hyper-V. Override with DEV_DB_PORT.
 */
const db = await startLocalPostgres(Number(process.env.DEV_DB_PORT ?? 54329), { persistent: resolve(import.meta.dirname, "../.pgdata") });
await runMigrations(db.url);
await seedDemo(db.url);
console.log(`PostgreSQL ready: DATABASE_URL=${db.url}\nPress Ctrl+C to stop.`);
const stop = async () => {
  await db.stop();
  process.exit(0);
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
setInterval(() => undefined, 1 << 30);

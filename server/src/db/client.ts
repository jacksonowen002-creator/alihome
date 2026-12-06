import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import type { Config } from "../config.js";
import * as schema from "./schema.js";

export type DB = NodePgDatabase<typeof schema>;

export function createDb(config: Config) {
  const pool = new pg.Pool({
    connectionString: config.DATABASE_URL,
    max: config.DATABASE_POOL_MAX,
    // Fail fast instead of piling up requests when the database is unreachable.
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    // A runaway query can't hold a connection for ever.
    statement_timeout: 10_000,
  });
  return { pool, db: drizzle(pool, { schema }) };
}

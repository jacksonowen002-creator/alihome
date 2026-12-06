import type { TestProject } from "vitest/node";
import { startLocalPostgres } from "../scripts/local-pg.js";
import { runMigrations } from "../src/db/migrate.js";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

/** A real PostgreSQL for the test run, migrated with the same migrations production uses. */
export default async function setup(project: TestProject) {
  const db = await startLocalPostgres(55_000 + Math.floor(Math.random() * 1000));
  await runMigrations(db.url);
  project.provide("databaseUrl", db.url);
  return () => db.stop();
}

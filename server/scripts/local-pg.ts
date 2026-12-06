import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

/**
 * A throwaway PostgreSQL for development and tests, run from node_modules (no install, no Docker).
 * Production uses a managed PostgreSQL; this is never deployed.
 */
export async function startLocalPostgres(port: number, opts: { persistent?: string } = {}) {
  const dir = opts.persistent ?? mkdtempSync(join(tmpdir(), "alihome-pg-"));
  const pg = new EmbeddedPostgres({ databaseDir: dir, port, user: "alihome", password: "alihome-local-only", persistent: Boolean(opts.persistent), onLog: () => undefined });
  try {
    await pg.initialise();
  } catch {
    // Already initialised (persistent dev database).
  }
  try {
    await pg.start();
  } catch {
    throw new Error(`PostgreSQL could not start on port ${port}. The port may be in use or reserved by Windows (see: netsh int ipv4 show excludedportrange protocol=tcp).`);
  }
  // Create the database unless it exists (an earlier run may have stopped before this step).
  await pg.createDatabase("alihome").catch(() => undefined);
  return {
    url: `postgres://alihome:alihome-local-only@127.0.0.1:${port}/alihome`,
    async stop() {
      await pg.stop();
      if (!opts.persistent) rmSync(dir, { recursive: true, force: true });
    },
  };
}

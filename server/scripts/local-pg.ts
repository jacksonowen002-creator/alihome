import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import pg_ from "pg";

/**
 * A throwaway PostgreSQL for development and tests, run from node_modules (no install, no Docker).
 * Production uses a managed PostgreSQL; this is never deployed.
 */
export async function startLocalPostgres(port: number, opts: { persistent?: string } = {}) {
  const dir = opts.persistent ?? mkdtempSync(join(tmpdir(), "alihome-pg-"));
  const pg = new EmbeddedPostgres({ databaseDir: dir, port, user: "alihome", password: "alihome-local-only", persistent: Boolean(opts.persistent), onLog: () => undefined,
    // UTF-8 like production. Without this, Windows initialises WIN1252 and text such as "₦" fails to save.
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
  });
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
  const url = `postgres://alihome:alihome-local-only@127.0.0.1:${port}/alihome`;
  const client = new pg_.Client({ connectionString: url });
  await client.connect();
  const { rows } = await client.query<{ server_encoding: string }>("show server_encoding");
  await client.end();
  if (rows[0]?.server_encoding !== "UTF8") {
    await pg.stop();
    throw new Error(`The local database in ${dir} was created as ${rows[0]?.server_encoding}, not UTF8. Delete that folder and run again.`);
  }
  return {
    url,
    async stop() {
      await pg.stop();
      if (!opts.persistent) rmSync(dir, { recursive: true, force: true });
    },
  };
}

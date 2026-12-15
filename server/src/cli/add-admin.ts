/**
 * Creates (or reactivates) an admin account for the desk. Admins sign in with an emailed code.
 *   npm run admin:add -- --email ops@alihome.ng --name "Ernest Eke"
 *   (in the container: node dist/cli/add-admin.js --email … --name …)
 */
import { parseArgs } from "node:util";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "../db/schema.js";

const { values } = parseArgs({ options: { email: { type: "string" }, name: { type: "string" } } });
const email = values.email?.trim().toLowerCase();
const name = values.name?.trim();
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name || name.length < 2) {
  console.error('Usage: add-admin --email you@example.com --name "Your Name"');
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 1 });
try {
  const db = drizzle(pool, { schema });
  const { users } = schema;
  const found = await db.query.users.findFirst({ where: and(eq(users.email, email), eq(users.role, "admin")) });
  if (found) {
    await db.update(users).set({ name, status: "active", emailVerifiedAt: found.emailVerifiedAt ?? new Date(), updatedAt: new Date() }).where(eq(users.id, found.id));
    console.log(`Admin ${email} is active.`);
  } else {
    await db.insert(users).values({ role: "admin", email, emailVerifiedAt: new Date(), name });
    console.log(`Admin ${email} created. Sign in on /admin/login with an emailed code.`);
  }
} finally {
  await pool.end();
}

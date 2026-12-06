import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { categories, users } from "../src/db/schema.js";

/**
 * Demo accounts that match the frontend's sample data, for local development and staging only.
 * Sign in with the phone numbers below; codes appear in the API log (SMS_PROVIDER=console).
 */
export const DEMO = {
  customer: { role: "customer" as const, phone: "+2348034127790", name: "Ada Okafor" },
  provider: { role: "provider" as const, phone: "+2348125560193", name: "Emeka Nwosu" },
};

export async function seedDemo(databaseUrl: string) {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  const db = drizzle(pool);
  try {
    await db.insert(users).values([DEMO.customer, DEMO.provider]).onConflictDoNothing();
    await db
      .insert(categories)
      .values(
        [["Cleaning", "sparkles", true], ["Plumbing", "wrench", false], ["Electrical", "zap", false], ["AC Repair", "snowflake", false], ["Painting", "roller", false], ["Pest Control", "bug", false], ["Laundry", "shirt", false]].map(
          ([name, icon, live], sort) => ({ name: name as string, icon: icon as string, live: live as boolean, sort }),
        ),
      )
      .onConflictDoNothing();
  } finally {
    await pool.end();
  }
}

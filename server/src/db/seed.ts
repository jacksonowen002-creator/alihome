import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { eq } from "drizzle-orm";
import { addresses, categories, listings, users } from "./schema.js";

/**
 * Demo accounts that match the frontend's sample data, for local development and staging only (never run on production).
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
    const [emeka] = await db.select({ id: users.id }).from(users).where(eq(users.phone, DEMO.provider.phone));
    const [ada] = await db.select({ id: users.id }).from(users).where(eq(users.phone, DEMO.customer.phone));
    if (emeka) {
      await db
        .insert(listings)
        .values([
          { slug: "deep-home-cleaning", title: "Deep home cleaning", category: "Cleaning", areas: ["Lekki", "Ikoyi", "Victoria Island", "Ajah"], image: "/design/banner_cleaner.jpg", gallery: ["/design/banner_cleaner.jpg", "/design/pop_bathroom.jpg", "/design/offer_kitchen.jpg"], rating: 0, reviews: 0, about: "Top-to-bottom clean of every room: kitchen degreasing, bathroom descaling, floors, windows and inside cabinets. I bring eco-friendly supplies and equipment. Tell me the size of your home for an official quote.", includes: ["Kitchen degreasing", "Bathroom descaling", "Inside cabinets and wardrobes", "Windows and frames", "Floors scrubbed and mopped"] },
          { slug: "sofa-upholstery-clean", title: "Sofa & upholstery clean", category: "Cleaning", areas: ["Lekki", "Ajah"], image: "/design/pop_sofa.jpg", gallery: ["/design/pop_sofa.jpg", "/design/offer_living.jpg", "/design/banner_couple.jpg"], rating: 0, reviews: 0, about: "Fabric and leather sofa cleaning with stain treatment, cushions, rugs and mattresses. Send a photo and the number of seats for an official quote.", includes: ["Vacuum and pre-treat stains", "Hot-water extraction (fabric)", "Leather clean and condition", "Cushions and throw pillows", "Quick-dry finish"] },
        ].map((l) => ({ ...l, providerId: emeka.id, live: true, status: "live" as const, reviewedAt: new Date() })))
        .onConflictDoNothing();
    }
    if (ada && !(await db.select({ id: addresses.id }).from(addresses).where(eq(addresses.userId, ada.id))).length) {
      await db.insert(addresses).values({ userId: ada.id, label: "Home", line: "14 Admiralty Way, Lekki Phase 1, Lagos", short: "Lekki Phase 1", area: "Lekki", icon: "home", primary: true });
    }
  } finally {
    await pool.end();
  }
}

// `node dist/db/seed.js` (staging): adds the demo accounts and categories. Safe to run twice.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  await seedDemo(url);
  console.log("Demo data seeded");
}

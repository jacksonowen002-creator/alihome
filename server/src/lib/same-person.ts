import { and, eq, inArray, ne, or, sql } from "drizzle-orm";
import type { DB } from "../db/client.js";
import { users } from "../db/schema.js";
import { conflict } from "./errors.js";

const mail = (s: string | null) => s?.trim().toLowerCase() || null;

/**
 * A customer account and a provider account that belong to one person: the same phone, or the same email.
 * One person may hold both, but never deals with themselves: a provider could otherwise book their own service
 * and write their own reviews.
 */
export async function samePerson(db: DB, a: string, b: string) {
  const rows = await db.select({ phone: users.phone, email: users.email }).from(users).where(inArray(users.id, [a, b]));
  const [x, y] = rows;
  if (!x || !y) return false;
  return (!!x.phone && x.phone === y.phone) || (!!mail(x.email) && mail(x.email) === mail(y.email));
}

export const ownProfile = () => conflict("This is your own provider profile. You can't book or message yourself.");

/** Refuses when the two accounts are one person's. */
export async function assertTwoPeople(db: DB, a: string, b: string) {
  if (await samePerson(db, a, b)) throw ownProfile();
}

/** The provider account that belongs to the same person as this customer account, if there is one. */
export async function ownProviderId(db: DB, customerId: string) {
  const me = await db.query.users.findFirst({ where: eq(users.id, customerId), columns: { phone: true, email: true } });
  if (!me) return null;
  const email = mail(me.email);
  const match = or(me.phone ? eq(users.phone, me.phone) : undefined, email ? sql`lower(${users.email}) = ${email}` : undefined);
  if (!match) return null;
  const p = await db.query.users.findFirst({ where: and(eq(users.role, "provider"), ne(users.id, customerId), match), columns: { id: true } });
  return p?.id ?? null;
}

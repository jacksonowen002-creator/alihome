import { and, asc, count, desc, eq, inArray, isNotNull, isNull, ne, not, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { addresses, bankAccounts, bookings, complaints, favorites, listings, notifications, otpCodes, providerApplications, users, walletEntries } from "../../db/schema.js";
import type { Deps } from "../../deps.js";
import { CONTACT } from "../../lib/contact.js";
import { badRequest, conflict, notFound, unauthorized } from "../../lib/errors.js";
import { noStore, parse, requireUser } from "../../lib/http.js";
import { ownProviderId } from "../../lib/same-person.js";
import { email, oneTarget, phone, REFRESH_COOKIE } from "../auth/routes.js";
import { toPublic, type AuthService } from "../auth/service.js";
import type { AuthUser } from "../auth/tokens.js";
import { TABS } from "../bookings/rules.js";
import { LISTINGS_KEY } from "../catalog/routes.js";

const MAX_ADDRESSES = 10;
const MAX_FAVORITES = 200;
const addressBody = z.object({
  id: z.string().uuid().optional(),
  label: z.string().trim().min(1).max(40),
  line: z.string().trim().min(5).max(200),
  short: z.string().trim().min(2).max(80),
  area: z.string().trim().min(2).max(60),
  icon: z.enum(["home", "building", "heart"]).default("home"),
  primary: z.boolean().default(false),
});
const slugParam = z.object({ slug: z.string().regex(/^[a-z0-9-]{1,80}$/) });
const contact = z.object({ phone: phone.optional(), email: email.optional() });

const toDTO = (a: typeof addresses.$inferSelect) => ({ id: a.id, label: a.label, line: a.line, short: a.short, area: a.area, icon: a.icon, primary: a.primary });

/** The signed-in person's own account: profile, contacts, sessions, favourites and saved addresses. */
export async function meRoutes(app: FastifyInstance, deps: Deps, auth: AuthService) {
  const { db, cache, files, sessions, config, log } = deps;

  /** Name, photo and switches. Phone and email change through a code sent to the new one. */
  app.patch("/v1/me", async (req, reply) => {
    const user = requireUser(req, "customer", "provider");
    const b = parse(
      z.object({
        name: z.string().trim().min(2, "Enter your name").max(80).refine((v) => !CONTACT.test(v), "Enter your name only").optional(),
        avatarUrl: z.string().max(500).nullable().optional(),
        prefs: z.object({ email: z.boolean(), offers: z.boolean() }).partial().optional(),
        available: z.boolean().optional(),
        days: z.array(z.boolean()).length(7).refine((d) => d.some(Boolean), "Keep at least one working day").optional(),
      }),
      req.body,
    );
    const cur = await db.query.users.findFirst({ where: eq(users.id, user.id) });
    if (!cur) throw unauthorized();
    if (b.avatarUrl) await files.claim(user.id, [b.avatarUrl], cur.avatarUrl ? [cur.avatarUrl] : []);
    const provider = user.role === "provider";
    const prefs = { ...b.prefs, ...(provider && b.days ? { days: b.days } : {}) };
    const [u] = await db
      .update(users)
      .set({
        ...(b.name ? { name: b.name } : {}),
        ...(b.avatarUrl !== undefined ? { avatarUrl: b.avatarUrl } : {}),
        ...(provider && b.available !== undefined ? { available: b.available } : {}),
        ...(Object.keys(prefs).length ? { prefs: sql`${users.prefs} || ${JSON.stringify(prefs)}::jsonb` } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .returning();
    if (provider) await cache.invalidate(LISTINGS_KEY);
    return noStore(reply).send({ user: toPublic(u!) });
  });

  app.post("/v1/me/contact/request", { config: { rateLimit: { max: 10, timeWindow: "15 minutes" } } }, async (req, reply) => {
    const user = requireUser(req, "customer", "provider");
    const t = parse(contact.superRefine(oneTarget), req.body);
    await auth.requestContact(user, t.phone ? { phone: t.phone } : { email: t.email! });
    return noStore(reply).code(202).send({ ok: true });
  });
  app.post("/v1/me/contact/verify", { config: { rateLimit: { max: 20, timeWindow: "15 minutes" } } }, async (req, reply) => {
    const user = requireUser(req, "customer", "provider");
    const { code, ...t } = parse(contact.extend({ code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") }).superRefine(oneTarget), req.body);
    return noStore(reply).send({ user: await auth.verifyContact(user, t.phone ? { phone: t.phone } : { email: t.email! }, code) });
  });

  const clearCookie = (reply: Parameters<typeof noStore>[0], role: AuthUser["role"]) => reply.clearCookie(REFRESH_COOKIE[role], { path: "/v1/auth", domain: config.COOKIE_DOMAIN || undefined });

  /** Signs out everywhere, this device included. */
  app.post("/v1/me/logout-all", async (req, reply) => {
    const user = requireUser(req);
    await sessions.revoke(db, user.id);
    clearCookie(reply, user.role);
    return noStore(reply).send({ ok: true });
  });

  /**
   * Deletes the account: name, contacts, photo, addresses, bank accounts and ID documents are removed and every
   * session ends. Bookings and payments stay for the other side and the books, without the name. Refused while a
   * job or money is still open.
   */
  async function removeAccount(user: AuthUser) {
    const provider = user.role === "provider";
    await db.transaction(async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.id, user.id)).for("update");
      if (!u || u.deletedAt) throw unauthorized();
      const open = await tx.$count(bookings, and(eq(provider ? bookings.providerId : bookings.customerId, user.id), inArray(bookings.status, [...TABS.active])));
      if (open) throw conflict(`You have ${open} open ${open === 1 ? "booking" : "bookings"}. Finish or cancel ${open === 1 ? "it" : "them"} first.`);
      const disputes = await tx.$count(complaints, and(eq(provider ? complaints.providerId : complaints.customerId, user.id), isNotNull(complaints.want), isNull(complaints.decision)));
      if (disputes) throw conflict("You have an open dispute. It has to be decided first.");
      if (provider) {
        // Same lock as a withdrawal, so money can't start moving while the account goes.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"wallet:" + user.id}))`);
        const [w] = await tx.select({ n: sql<string>`coalesce(sum(${walletEntries.amount}), 0)` }).from(walletEntries).where(and(eq(walletEntries.providerId, user.id), not(eq(walletEntries.status, "rejected"))));
        if (Number(w?.n ?? 0) > 0) throw conflict("You still have money in your wallet. Withdraw it first, or contact support if it's under the minimum.");
        if (await tx.$count(walletEntries, and(eq(walletEntries.providerId, user.id), eq(walletEntries.status, "pending")))) throw conflict("A withdrawal is still being processed.");
        await tx.update(listings).set({ status: "deleted", live: false }).where(eq(listings.providerId, user.id));
        await tx.delete(bankAccounts).where(eq(bankAccounts.providerId, user.id));
        await tx.update(providerApplications).set({ documents: {}, name: "Deleted", phone: "", email: "" }).where(eq(providerApplications.providerId, user.id));
      }
      if (u.phone) await tx.delete(otpCodes).where(eq(otpCodes.phone, u.phone));
      if (u.email) await tx.delete(otpCodes).where(eq(otpCodes.email, u.email));
      await tx.delete(addresses).where(eq(addresses.userId, user.id));
      await tx.delete(favorites).where(eq(favorites.userId, user.id));
      await tx.delete(notifications).where(eq(notifications.userId, user.id));
      await tx
        .update(users)
        .set({ name: provider ? "Former provider" : "Former customer", phone: null, email: null, emailVerifiedAt: null, avatarUrl: null, prefs: {}, available: false, status: "suspended", deletedAt: new Date(), updatedAt: new Date() })
        .where(eq(users.id, user.id));
    });
    await sessions.revoke(db, user.id);
    if (provider) await cache.invalidate(LISTINGS_KEY);
    log.info({ user: user.id, role: user.role }, "Account deleted by its owner");
  }
  app.post("/v1/me/delete", { config: { rateLimit: { max: 10, timeWindow: "1 hour" } } }, async (req, reply) => {
    const user = requireUser(req, "customer", "provider");
    parse(z.object({ confirm: z.literal("DELETE", { error: "Type DELETE to confirm" }) }), req.body);
    await removeAccount(user);
    clearCookie(reply, user.role);
    return noStore(reply).send({ ok: true });
  });

  // Favourite services, by slug.
  const favs = async (userId: string) => (await db.select({ slug: listings.slug }).from(favorites).innerJoin(listings, eq(listings.id, favorites.listingId)).where(eq(favorites.userId, userId)).orderBy(desc(favorites.createdAt))).map((r) => r.slug);
  /** The provider profile that is this customer's own (same phone or email), so the site doesn't offer to book it. */
  app.get("/v1/me/own-provider", async (req, reply) => noStore(reply).send({ providerId: await ownProviderId(db, requireUser(req, "customer").id) }));

  app.get("/v1/me/favorites", async (req, reply) => noStore(reply).send({ favorites: await favs(requireUser(req, "customer").id) }));
  app.put("/v1/me/favorites/:slug", async (req, reply) => {
    const user = requireUser(req, "customer");
    const l = await db.query.listings.findFirst({ where: and(eq(listings.slug, parse(slugParam, req.params).slug), eq(listings.live, true)), columns: { id: true } });
    if (!l) throw notFound("Service not found");
    if ((await db.$count(favorites, eq(favorites.userId, user.id))) >= MAX_FAVORITES) throw conflict(`You can save up to ${MAX_FAVORITES} services.`);
    await db.insert(favorites).values({ userId: user.id, listingId: l.id }).onConflictDoNothing();
    return noStore(reply).send({ favorites: await favs(user.id) });
  });
  app.delete("/v1/me/favorites/:slug", async (req, reply) => {
    const user = requireUser(req, "customer");
    const { slug } = parse(slugParam, req.params);
    await db.delete(favorites).where(and(eq(favorites.userId, user.id), inArray(favorites.listingId, db.select({ id: listings.id }).from(listings).where(eq(listings.slug, slug)))));
    return noStore(reply).send({ favorites: await favs(user.id) });
  });

  // Saved addresses. One is primary; the first one saved becomes primary automatically.
  const list = async (userId: string) => (await db.select().from(addresses).where(eq(addresses.userId, userId)).orderBy(desc(addresses.primary), asc(addresses.createdAt))).map(toDTO);

  app.get("/v1/me/addresses", async (req, reply) => {
    const user = requireUser(req, "customer");
    return noStore(reply).send({ addresses: await list(user.id) });
  });

  /** Creates, or updates when `id` is one of yours. Returns the whole list (primary may have moved). */
  app.post("/v1/me/addresses", async (req, reply) => {
    const user = requireUser(req, "customer");
    const { id, ...a } = parse(addressBody, req.body);
    await db.transaction(async (tx) => {
      const [{ n }] = (await tx.select({ n: count() }).from(addresses).where(eq(addresses.userId, user.id))) as [{ n: number }];
      let saved: string;
      if (id) {
        const [u] = await tx.update(addresses).set(a).where(and(eq(addresses.id, id), eq(addresses.userId, user.id))).returning({ id: addresses.id });
        if (!u) throw notFound("Address not found");
        saved = u.id;
      } else {
        if (n >= MAX_ADDRESSES) throw badRequest(`Up to ${MAX_ADDRESSES} addresses`);
        const [c] = await tx.insert(addresses).values({ ...a, userId: user.id, primary: a.primary || n === 0 }).returning({ id: addresses.id });
        saved = c!.id;
      }
      if (a.primary) await tx.update(addresses).set({ primary: false }).where(and(eq(addresses.userId, user.id), ne(addresses.id, saved)));
    });
    return noStore(reply).send({ addresses: await list(user.id) });
  });

  app.delete("/v1/me/addresses/:id", async (req, reply) => {
    const user = requireUser(req, "customer");
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params);
    await db.transaction(async (tx) => {
      const [gone] = await tx.delete(addresses).where(and(eq(addresses.id, id), eq(addresses.userId, user.id))).returning();
      if (!gone) throw notFound("Address not found");
      // Keep one primary address if any are left.
      if (gone.primary) {
        const [next] = await tx.select({ id: addresses.id }).from(addresses).where(eq(addresses.userId, user.id)).orderBy(asc(addresses.createdAt)).limit(1);
        if (next) await tx.update(addresses).set({ primary: true }).where(eq(addresses.id, next.id));
      }
    });
    return noStore(reply).send({ addresses: await list(user.id) });
  });
}

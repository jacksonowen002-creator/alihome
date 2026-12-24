import { randomBytes } from "node:crypto";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import type { Deps } from "../../deps.js";
import { adminLog, appSettings, categories, listings, users, type WorkRow } from "../../db/schema.js";
import { CONTACT } from "../../lib/contact.js";
import { badRequest, conflict, forbidden, notFound } from "../../lib/errors.js";
import type { AuthUser } from "../auth/tokens.js";
import { LISTINGS_KEY } from "../catalog/routes.js";
import type { NotificationService } from "../notifications/service.js";

export const MAX_LISTINGS = 20;
export const MAX_WORK = 6;
export type ListingInput = { slug?: string; title: string; category: string; about: string; includes: string[]; areas: string[]; photos: string[]; work: WorkRow[]; submit: boolean };
type Row = typeof listings.$inferSelect;

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");

const toDTO = (l: Row) => ({
  id: l.id,
  slug: l.slug,
  title: l.title,
  category: l.category,
  about: l.about,
  includes: l.includes,
  areas: l.areas,
  photos: l.gallery,
  work: l.work,
  status: l.status,
  ...(l.reviewNote ? { reviewNote: l.reviewNote } : {}),
  rating: l.rating / 10,
  reviews: l.reviews,
  updatedAt: l.updatedAt.toISOString(),
});

/**
 * A provider's services. A new one waits for the admin; once approved the provider can edit, pause and resume it
 * without waiting again, and the desk shows it as "edited" until someone has looked.
 */
export function createListingService(deps: Deps, notes: NotificationService) {
  const { db, cache, files } = deps;

  async function liveCategory(name: string) {
    const row = await db.query.appSettings.findFirst({ where: eq(appSettings.key, "site") });
    const saved = (row?.value as { categories?: { name: string; live: boolean }[] } | undefined)?.categories;
    const list = saved ?? (await db.select({ name: categories.name, live: categories.live }).from(categories));
    return !list.length || list.some((c) => c.name === name && c.live);
  }
  const mine = async (user: AuthUser) => (await db.select().from(listings).where(and(eq(listings.providerId, user.id), ne(listings.status, "deleted"))).orderBy(desc(listings.createdAt))).map(toDTO);

  return {
    mine,

    async save(user: AuthUser, v: ListingInput) {
      if (!(await liveCategory(v.category))) throw badRequest(`${v.category} isn't open on Alihome yet`);
      if (CONTACT.test([v.title, v.about, ...v.includes, ...v.work.map((w) => w.caption)].join("\n"))) throw badRequest("Leave out phone numbers, emails and account numbers. Customers reach you in Alihome.");
      if (v.submit && v.about.length < 20) throw badRequest("Describe what's included (at least 20 characters).");
      if (v.submit && !v.areas.length) throw badRequest("Pick at least one area.");
      const cur = v.slug ? await db.query.listings.findFirst({ where: and(eq(listings.slug, v.slug), eq(listings.providerId, user.id), ne(listings.status, "deleted")) }) : undefined;
      if (v.slug && !cur) throw notFound("Service not found");
      if (!cur && (await db.$count(listings, and(eq(listings.providerId, user.id), ne(listings.status, "deleted")))) >= MAX_LISTINGS) throw conflict(`You can have up to ${MAX_LISTINGS} services. Delete one first.`);
      // Approved before: stays the provider's to publish. Anything else goes to the admin first.
      const status: Row["status"] = cur?.reviewedAt && (cur.status === "live" || cur.status === "paused") ? (v.submit ? "live" : "paused") : v.submit ? "review" : "draft";
      // Customers choose by what they see: a service isn't sent for review without a photo of the work.
      if (status === "review" && !v.photos.length) throw badRequest("Add at least one photo of your work.");
      const shown = [...v.photos, ...v.work.flatMap((w) => [w.before, w.after])];
      await files.claim(user.id, shown, cur ? [...cur.gallery, ...(cur.image ? [cur.image] : []), ...cur.work.flatMap((w) => [w.before, w.after])] : []);

      const now = new Date();
      const set = { title: v.title, category: v.category, about: v.about, includes: v.includes, areas: [...new Set(v.areas)], gallery: v.photos, image: v.photos[0] ?? null, work: v.work, updatedAt: now };
      const values = { ...set, status, live: status === "live", ...(status === "review" ? { reviewNote: null } : {}) };
      if (cur) {
        // Only if the admin didn't decide on it meanwhile: an edit must never put a just-rejected service back live.
        const done = await db.update(listings).set(values).where(and(eq(listings.id, cur.id), eq(listings.status, cur.status))).returning({ id: listings.id });
        if (!done.length) throw conflict("This service just changed. Open it again and retry.");
      }
      else await db.insert(listings).values({ ...values, providerId: user.id, slug: `${slugify(v.title) || "service"}-${randomBytes(3).toString("hex")}` });
      await cache.invalidate(LISTINGS_KEY);
      if (status === "review" && cur?.status !== "review") notes.alertAdmins("A service is waiting for review", `"${v.title}" (${v.category}) was sent for review.`, "/admin/services");
      return { status, listings: await mine(user) };
    },

    async setStatus(user: AuthUser, slug: string, to: "live" | "paused" | "deleted") {
      const cur = await db.query.listings.findFirst({ where: and(eq(listings.slug, slug), eq(listings.providerId, user.id), ne(listings.status, "deleted")) });
      if (!cur) throw notFound("Service not found");
      const ok = to === "deleted" || (to === "paused" && cur.status === "live") || (to === "live" && cur.status === "paused" && !!cur.reviewedAt);
      if (!ok) throw conflict(to === "live" ? "Send this service for review first." : "Only a live service can be paused.");
      const done = await db.update(listings).set({ status: to, live: to === "live" }).where(and(eq(listings.id, cur.id), eq(listings.status, cur.status))).returning({ id: listings.id });
      if (!done.length) throw conflict("This service just changed. Try again.");
      await cache.invalidate(LISTINGS_KEY);
      return mine(user);
    },

    /* ---------- admin desk ---------- */

    async adminList(limit = 1000) {
      const rows = await db
        .select({ l: listings, p: { id: users.id, name: users.name, avatarUrl: users.avatarUrl, status: users.status } })
        .from(listings)
        .innerJoin(users, eq(users.id, listings.providerId))
        .where(inArray(listings.status, ["review", "live", "paused", "rejected"]))
        .orderBy(desc(listings.updatedAt))
        .limit(limit);
      return rows.map(({ l, p }) => ({ ...toDTO(l), provider: p, edited: l.status !== "review" && !!l.reviewedAt && l.updatedAt.getTime() > l.reviewedAt.getTime() }));
    },

    /** Approve puts it live (and clears "edited"); reject takes it off the site with a reason the provider sees. */
    async decide(admin: AuthUser, adminName: string, id: string, approve: boolean, note?: string) {
      if (admin.role !== "admin") throw forbidden();
      const why = note?.trim();
      if (!approve && !why) throw badRequest("Tell the provider what to fix.");
      let sent: Awaited<ReturnType<NotificationService["insert"]>> = [];
      await db.transaction(async (tx) => {
        const [l] = await tx.select().from(listings).where(eq(listings.id, id)).for("update");
        if (!l || l.status === "draft" || l.status === "deleted") throw notFound("Service not found");
        const now = new Date();
        // A service the provider paused stays paused when its edit is approved.
        const status: Row["status"] = !approve ? "rejected" : l.status === "paused" ? "paused" : "live";
        await tx.update(listings).set({ status, live: status === "live", reviewedAt: approve ? now : null, reviewNote: approve ? null : why, ...(approve ? { updatedAt: now } : {}) }).where(eq(listings.id, id));
        if (l.status !== status)
          sent = await notes.insert(tx, [
            approve
              ? { userId: l.providerId, kind: "booking", title: "Your service is live", body: `${l.title} is approved. Customers can request quotes.`, href: "/provider/services" }
              : { userId: l.providerId, kind: "booking", title: "Your service needs a change", body: `${l.title}: ${why}`, href: "/provider/services" },
          ]);
        await tx.insert(adminLog).values({ adminId: admin.id, action: approve ? "service.approve" : "service.reject", target: id, text: `${adminName} ${approve ? "approved" : "rejected"} the service ${l.title}${approve ? "" : `: ${why}`}`.slice(0, 300) });
      });
      notes.emit(sent);
      await cache.invalidate(LISTINGS_KEY);
    },
  };
}
export type ListingService = ReturnType<typeof createListingService>;

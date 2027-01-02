import type { FastifyInstance } from "fastify";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Deps } from "../../deps.js";
import { categories, listings, users } from "../../db/schema.js";
import { notFound } from "../../lib/errors.js";
import { parse } from "../../lib/http.js";

export const CATEGORIES_KEY = "catalog:categories";
export const LISTINGS_KEY = "catalog:listings";
/** Browsers ask every time, so an approved, edited or hidden service shows at once; the server answers from its own cache. */
const PUBLIC = "no-cache";

/**
 * Public, cacheable data. Two layers: the shared cache (Redis) in front of the database, and HTTP
 * caching so Vercel's CDN and browsers can serve repeats without reaching the API.
 * Admin changes call cache.invalidate(CATEGORIES_KEY) (admin milestone).
 */
export async function catalogRoutes(app: FastifyInstance, deps: Deps) {
  app.get("/v1/catalog/categories", async (_req, reply) => {
    const list = await deps.cache.wrap(CATEGORIES_KEY, 300, () =>
      deps.db.select({ name: categories.name, icon: categories.icon, live: categories.live }).from(categories).orderBy(asc(categories.sort)),
    );
    return reply.header("cache-control", PUBLIC).send({ categories: list });
  });

  /** Live listings from active providers. Small enough to cache whole; filtering happens on the site for now. */
  const live = () =>
    deps.cache.wrap(LISTINGS_KEY, 300, async () =>
      (
        await deps.db
          .select({ l: listings, p: { id: users.id, name: users.name, avatarUrl: users.avatarUrl } })
          .from(listings)
          .innerJoin(users, eq(users.id, listings.providerId))
          .where(and(eq(listings.live, true), eq(users.status, "active"), eq(users.available, true)))
          .orderBy(desc(listings.rating), asc(listings.title))
      ).map(({ l, p }) => ({
        slug: l.slug,
        title: l.title,
        category: l.category,
        about: l.about,
        includes: l.includes,
        areas: l.areas,
        image: l.image,
        gallery: l.gallery,
        work: l.work,
        rating: l.rating / 10,
        reviews: l.reviews,
        provider: p,
      })),
    );

  app.get("/v1/catalog/listings", async (_req, reply) => reply.header("cache-control", PUBLIC).send({ listings: await live() }));

  app.get("/v1/catalog/listings/:slug", async (req, reply) => {
    const { slug } = parse(z.object({ slug: z.string().regex(/^[a-z0-9-]{1,80}$/) }), req.params);
    const l = (await live()).find((x) => x.slug === slug);
    if (!l) throw notFound("Service not found");
    return reply.header("cache-control", PUBLIC).send({ listing: l });
  });
}

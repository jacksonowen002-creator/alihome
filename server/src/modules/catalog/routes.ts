import type { FastifyInstance } from "fastify";
import { asc } from "drizzle-orm";
import type { Deps } from "../../deps.js";
import { categories } from "../../db/schema.js";

export const CATEGORIES_KEY = "catalog:categories";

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
    return reply.header("cache-control", "public, max-age=60, s-maxage=300, stale-while-revalidate=600").send({ categories: list });
  });
}

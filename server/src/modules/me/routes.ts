import { and, asc, count, desc, eq, ne } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { addresses } from "../../db/schema.js";
import type { Deps } from "../../deps.js";
import { badRequest, notFound } from "../../lib/errors.js";
import { noStore, parse, requireUser } from "../../lib/http.js";

const MAX_ADDRESSES = 10;
const addressBody = z.object({
  id: z.string().uuid().optional(),
  label: z.string().trim().min(1).max(40),
  line: z.string().trim().min(5).max(200),
  short: z.string().trim().min(2).max(80),
  area: z.string().trim().min(2).max(60),
  icon: z.enum(["home", "building", "heart"]).default("home"),
  primary: z.boolean().default(false),
});

const toDTO = (a: typeof addresses.$inferSelect) => ({ id: a.id, label: a.label, line: a.line, short: a.short, area: a.area, icon: a.icon, primary: a.primary });

/** The customer's saved addresses. One is primary; the first one saved becomes primary automatically. */
export async function meRoutes(app: FastifyInstance, { db }: Deps) {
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

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { noStore, parse, requireUser } from "../../lib/http.js";
import { MAX_WORK, type ListingService } from "./service.js";

const text = (max: number) => z.string().trim().max(max);
const slug = z.string().regex(/^[a-z0-9-]{1,80}$/);
export const photoUrl = z.string().min(1).max(500);

export async function listingRoutes(app: FastifyInstance, listings: ListingService) {
  app.get("/v1/provider/listings", async (req, reply) => noStore(reply).send({ listings: await listings.mine(requireUser(req, "provider")) }));

  app.post("/v1/provider/listings", async (req, reply) => {
    const user = requireUser(req, "provider");
    const input = parse(
      z.object({
        slug: slug.optional(),
        title: text(60).min(4, "Give your service a clear title."),
        category: text(60).min(2),
        about: text(1200).default(""),
        includes: z.array(text(80).min(2)).max(12).default([]),
        areas: z.array(text(60).min(2)).max(30).default([]),
        photos: z.array(photoUrl).max(8).default([]),
        work: z.array(z.object({ before: photoUrl, after: photoUrl, caption: text(80).default("") })).max(MAX_WORK).default([]),
        submit: z.boolean(),
      }),
      req.body,
    );
    return noStore(reply).send(await listings.save(user, input));
  });

  app.post("/v1/provider/listings/:slug/status", async (req, reply) => {
    const user = requireUser(req, "provider");
    const { status } = parse(z.object({ status: z.enum(["live", "paused", "deleted"]) }), req.body);
    return noStore(reply).send({ listings: await listings.setStatus(user, parse(z.object({ slug }), req.params).slug, status) });
  });
}

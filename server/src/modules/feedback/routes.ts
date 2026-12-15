import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { noStore, parse, requireUser } from "../../lib/http.js";
import { EVIDENCE_MAX_CHARS, EVIDENCE_MAX_PHOTOS, type FeedbackService } from "./service.js";

const text = (max: number) => z.string().trim().max(max);
const photos = z.array(z.string().min(1).max(500)).max(6).default([]);
const idParam = z.object({ id: z.string().uuid() });
/** Complaint and dispute evidence: storage links, or small images inline until storage exists (checked again in the service). */
export const evidence = z.array(z.string().max(EVIDENCE_MAX_CHARS)).max(EVIDENCE_MAX_PHOTOS).default([]);
/** Room for four downscaled phone photos. */
const EVIDENCE_BODY = 4 * 1024 * 1024;

/** Milestone 4: complaints and disputes, reviews. The admin's dispute decision route arrives with the admin desk. */
export async function feedbackRoutes(app: FastifyInstance, feedback: FeedbackService) {
  app.post("/v1/complaints", { bodyLimit: EVIDENCE_BODY }, async (req, reply) => {
    const user = requireUser(req, "customer");
    const input = parse(
      z.object({
        bookingId: z.string().uuid(),
        reason: text(80).min(3),
        details: text(2000).min(10, "Tell us what happened in a sentence or two"),
        photos: evidence,
        want: z.enum(["fix", "partial", "full"]).optional(),
      }),
      req.body,
    );
    return noStore(reply).code(201).send({ complaint: await feedback.create(user, input) });
  });

  app.get("/v1/complaints", async (req, reply) => {
    const user = requireUser(req, "customer", "provider");
    return noStore(reply).send({ complaints: await feedback.list(user) });
  });

  app.post("/v1/complaints/:id/response", { bodyLimit: EVIDENCE_BODY }, async (req, reply) => {
    const user = requireUser(req, "provider");
    const input = parse(z.object({ text: text(2000).min(10, "Explain your side in a sentence or two"), photos: evidence }), req.body);
    return noStore(reply).send({ complaint: await feedback.respond(user, parse(idParam, req.params).id, input) });
  });

  // The dispute's conversation: customer, provider and the Alihome team, with photos. Open disputes only.
  app.post("/v1/complaints/:id/messages", { bodyLimit: EVIDENCE_BODY }, async (req, reply) => {
    const user = requireUser(req, "customer", "provider");
    const input = parse(z.object({ text: text(1000).min(2, "Write a message"), photos: evidence }), req.body);
    const { notes: _notes, ...complaint } = await feedback.message(user, parse(idParam, req.params).id, input);
    return noStore(reply).send({ complaint });
  });

  app.post("/v1/bookings/:id/review", async (req, reply) => {
    const user = requireUser(req, "customer");
    const input = parse(z.object({ stars: z.number().int().min(1).max(5), tags: z.array(text(30).min(1)).max(6).default([]), text: text(1000).default(""), photos }), req.body);
    return noStore(reply).code(201).send({ booking: await feedback.review(user, parse(idParam, req.params).id, input) });
  });

  app.get("/v1/catalog/listings/:slug/reviews", async (req, reply) => {
    const { slug } = parse(z.object({ slug: z.string().regex(/^[a-z0-9-]{1,80}$/) }), req.params);
    return reply.header("cache-control", "public, max-age=60, s-maxage=300").send({ reviews: await feedback.listingReviews(slug) });
  });
}

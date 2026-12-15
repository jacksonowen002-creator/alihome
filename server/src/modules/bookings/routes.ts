import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { noStore, parse, requireUser } from "../../lib/http.js";
import { MAX_QUOTE, MIN_QUOTE } from "./rules.js";
import type { BookingService } from "./service.js";

const idParam = z.object({ id: z.string().uuid() });
const text = (max: number) => z.string().trim().max(max);

export const requestBody = z.object({
  listingSlug: z.string().regex(/^[a-z0-9-]{1,80}$/),
  description: text(2000).min(10, "Describe the job in a sentence or two"),
  photos: z.array(z.string().min(1).max(500)).max(6).default([]),
  addressId: z.string().uuid(),
  date: z.string().datetime({ offset: true }),
});

export const quotationBody = z.object({
  amount: z.number().int("Whole naira only").min(MIN_QUOTE, `At least ₦${MIN_QUOTE.toLocaleString()}`).max(MAX_QUOTE),
  date: z.string().datetime({ offset: true }),
  notes: text(1000).default(""),
  scope: text(200).optional(),
  supplies: text(120).optional(),
  validHours: z.union([z.literal(24), z.literal(48), z.literal(168)]),
});

/**
 * Bookings: request → quotation → accept or decline (milestone 2), then the paid job: start, done, confirm (milestone 3).
 * Every route is for the two people on the booking only; amounts and statuses are decided here, never by the client.
 */
export async function bookingRoutes(app: FastifyInstance, bookings: BookingService) {
  app.get("/v1/bookings", async (req, reply) => {
    const user = requireUser(req, "customer", "provider");
    const q = parse(z.object({ tab: z.enum(["active", "completed", "cancelled"]).default("active"), before: z.string().datetime().optional(), limit: z.coerce.number().int().min(1).max(50).default(20) }), req.query);
    return noStore(reply).send(await bookings.list(user, q.tab, q.before, q.limit));
  });

  app.get("/v1/bookings/:id", async (req, reply) => {
    const user = requireUser(req, "customer", "provider");
    return noStore(reply).send({ booking: await bookings.get(user, parse(idParam, req.params).id) });
  });

  app.post("/v1/bookings", async (req, reply) => {
    const user = requireUser(req, "customer");
    return noStore(reply).code(201).send({ booking: await bookings.request(user, parse(requestBody, req.body)) });
  });

  app.post("/v1/bookings/:id/quotation", async (req, reply) => {
    const user = requireUser(req, "provider");
    return noStore(reply).send({ booking: await bookings.sendQuotation(user, parse(idParam, req.params).id, parse(quotationBody, req.body)) });
  });

  app.post("/v1/bookings/:id/quotation/respond", async (req, reply) => {
    const user = requireUser(req, "customer");
    const { accept, addressId, quotationRef } = parse(z.object({ accept: z.boolean(), addressId: z.string().uuid().optional(), quotationRef: z.string().max(20).optional() }), req.body);
    return noStore(reply).send({ booking: await bookings.respond(user, parse(idParam, req.params).id, accept, addressId, quotationRef) });
  });

  // An offer sent from a chat, without a request first.
  app.post("/v1/bookings/offer", async (req, reply) => {
    const user = requireUser(req, "provider");
    const input = parse(quotationBody.extend({ threadId: z.string().uuid(), listingSlug: z.string().regex(/^[a-z0-9-]{1,80}$/).optional(), description: text(2000).optional() }), req.body);
    return noStore(reply).code(201).send({ booking: await bookings.offer(user, input) });
  });

  app.post("/v1/bookings/:id/decline", async (req, reply) => {
    const user = requireUser(req, "provider");
    const { reason } = parse(z.object({ reason: text(300).optional() }), req.body ?? {});
    return noStore(reply).send({ booking: await bookings.decline(user, parse(idParam, req.params).id, reason) });
  });

  // Milestone 3: the paid job. The provider starts it and marks it done; the customer confirms, which releases the money.
  for (const [path, role, run] of [
    ["start", "provider", bookings.start],
    ["done", "provider", bookings.markDone],
    ["remind-payment", "provider", bookings.remind],
    ["confirm", "customer", bookings.confirm],
  ] as const) {
    app.post(`/v1/bookings/:id/${path}`, async (req, reply) => {
      const user = requireUser(req, role);
      return noStore(reply).send({ booking: await run(user, parse(idParam, req.params).id) });
    });
  }

  // Customer or provider, before the job starts. A paid booking is refunded in full either way.
  app.post("/v1/bookings/:id/cancel", async (req, reply) => {
    const user = requireUser(req, "customer", "provider");
    const { reason } = parse(z.object({ reason: text(300).min(3, "Tell them why") }), req.body);
    return noStore(reply).send({ booking: await bookings.cancel(user, parse(idParam, req.params).id, reason) });
  });

  // A new start time for a booked job: one side proposes, the other accepts. The proposer can take it back.
  app.post("/v1/bookings/:id/reschedule", async (req, reply) => {
    const user = requireUser(req, "customer", "provider");
    const input = parse(z.object({ date: z.string().datetime({ offset: true }), note: text(200).default("") }), req.body);
    return noStore(reply).send({ booking: await bookings.reschedule(user, parse(idParam, req.params).id, input) });
  });
  app.post("/v1/bookings/:id/reschedule/respond", async (req, reply) => {
    const user = requireUser(req, "customer", "provider");
    const { accept } = parse(z.object({ accept: z.boolean() }), req.body);
    return noStore(reply).send({ booking: await bookings.answerReschedule(user, parse(idParam, req.params).id, accept) });
  });
}

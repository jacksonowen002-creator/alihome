import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { noStore, parse, requireUser } from "../../lib/http.js";
import type { NotificationService } from "./service.js";

export async function notificationRoutes(app: FastifyInstance, notes: NotificationService) {
  app.get("/v1/notifications", async (req, reply) => {
    const user = requireUser(req, "customer", "provider");
    const q = parse(z.object({ before: z.string().datetime().optional(), limit: z.coerce.number().int().min(1).max(50).default(30) }), req.query);
    return noStore(reply).send(await notes.list(user, q.before, q.limit));
  });

  app.post("/v1/notifications/:id/read", async (req, reply) => {
    const user = requireUser(req, "customer", "provider");
    await notes.read(user, parse(z.object({ id: z.string().uuid() }), req.params).id);
    return reply.code(204).send();
  });

  app.post("/v1/notifications/read-all", async (req, reply) => {
    const user = requireUser(req, "customer", "provider");
    await notes.readAll(user);
    return reply.code(204).send();
  });
}

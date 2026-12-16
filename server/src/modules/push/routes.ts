import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Deps } from "../../deps.js";
import { HttpError } from "../../lib/errors.js";
import { noStore, parse, requireUser } from "../../lib/http.js";
import { isPushEndpoint } from "./service.js";

const endpoint = z.string().max(1000).refine(isPushEndpoint, "This browser's push service isn't supported");
const b64 = (max: number) => z.string().min(16).max(max).regex(/^[\w-]+=*$/);

/** Push notifications on this device. The site asks for permission first, only after a tap. */
export async function pushRoutes(app: FastifyInstance, { push }: Deps) {
  app.get("/v1/push/key", async (_req, reply) => noStore(reply).send({ key: push.publicKey }));

  app.post("/v1/push/subscriptions", async (req, reply) => {
    const user = requireUser(req, "customer", "provider", "admin");
    const b = parse(z.object({ endpoint, keys: z.object({ p256dh: b64(200), auth: b64(100) }) }), req.body);
    if (!push.publicKey) throw new HttpError(503, "push_off", "Push notifications aren't switched on yet.");
    await push.subscribe(user.id, { endpoint: b.endpoint, ...b.keys });
    return reply.code(204).send();
  });

  app.post("/v1/push/unsubscribe", async (req, reply) => {
    const user = requireUser(req, "customer", "provider", "admin");
    await push.unsubscribe(user.id, parse(z.object({ endpoint: z.string().max(1000) }), req.body).endpoint);
    return reply.code(204).send();
  });
}

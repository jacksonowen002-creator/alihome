import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Deps } from "../../deps.js";
import { clientIp, noStore, parse, requireUser } from "../../lib/http.js";
import type { SupportService } from "./service.js";

const text = (max: number) => z.string().trim().max(max);

export async function supportRoutes(app: FastifyInstance, { config }: Deps, support: SupportService) {
  app.post("/v1/support", async (req, reply) => {
    const input = parse(
      z.object({
        topic: text(60).min(3),
        message: text(2000).min(10, "Tell us a little more (at least 10 characters)"),
        name: text(80).min(2).optional(),
        email: z.string().trim().toLowerCase().max(254).pipe(z.email({ message: "Enter a valid email address" })).optional(),
      }),
      req.body,
    );
    const user = req.user ? requireUser(req, "customer", "provider") : undefined;
    return noStore(reply).code(201).send({ ticket: await support.create(user, clientIp(req, config.CLIENT_IP_HEADER), input) });
  });

  app.get("/v1/support", async (req, reply) => noStore(reply).send({ tickets: await support.mine(requireUser(req, "customer", "provider")) }));

  app.post("/v1/support/:id/messages", async (req, reply) => {
    const user = requireUser(req, "customer", "provider");
    const { text: body } = parse(z.object({ text: text(2000).min(2) }), req.body);
    return noStore(reply).send({ ticket: await support.reply(user, parse(z.object({ id: z.uuid() }), req.params).id, body) });
  });
}

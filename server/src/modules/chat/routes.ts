import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Deps } from "../../deps.js";
import { noStore, parse, requireUser } from "../../lib/http.js";
import type { ChatService } from "./service.js";

const id = z.object({ id: z.string().uuid() });
export const sendBody = z.object({ text: z.string().min(1).max(2000).optional(), photo: z.string().max(500).optional(), clientId: z.string().min(8).max(64).regex(/^[\w-]+$/).optional() });

export async function chatRoutes(app: FastifyInstance, _deps: Deps, chat: ChatService) {
  // ?messages=100 adds the last messages of every conversation, so an inbox loads in one request.
  app.get("/v1/threads", async (req, reply) => {
    const user = requireUser(req, "customer", "provider");
    const { messages } = parse(z.object({ messages: z.coerce.number().int().min(0).max(100).default(0) }), req.query);
    const threads = await chat.list(user);
    return noStore(reply).send({ threads, ...(messages ? { messages: await chat.recent(user, threads.map((t) => t.id), messages) } : {}) });
  });

  app.post("/v1/threads", async (req, reply) => {
    const user = requireUser(req, "customer");
    const { providerId } = parse(z.object({ providerId: z.string().uuid() }), req.body);
    const t = await chat.open(user, providerId);
    return noStore(reply).code(t.created ? 201 : 200).send({ id: t.id });
  });

  app.get("/v1/threads/:id/messages", async (req, reply) => {
    const user = requireUser(req, "customer", "provider");
    const { id: threadId } = parse(id, req.params);
    const q = parse(z.object({ before: z.string().datetime().optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }), req.query);
    return noStore(reply).send({ messages: await chat.history(user, threadId, q.before, q.limit) });
  });

  app.post("/v1/threads/:id/messages", async (req, reply) => {
    const user = requireUser(req, "customer", "provider");
    const { id: threadId } = parse(id, req.params);
    const body = parse(sendBody, req.body);
    return noStore(reply).code(201).send({ message: await chat.send(user, threadId, body) });
  });

  app.post("/v1/threads/:id/read", async (req, reply) => {
    const user = requireUser(req, "customer", "provider");
    const { id: threadId } = parse(id, req.params);
    return noStore(reply).send(await chat.markRead(user, threadId));
  });
}

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Deps } from "../../deps.js";
import { badRequest } from "../../lib/errors.js";
import { noStore, parse, requireUser } from "../../lib/http.js";
import { MAX_UPLOAD_BYTES } from "./service.js";

/** Photo uploads: the raw image as the request body. The answer's `url` is what bookings, chat, reviews and services accept. */
export async function fileRoutes(app: FastifyInstance, { files }: Deps) {
  await app.register(async (scope) => {
    // Signed in first, so a stranger can't make the server read megabytes.
    scope.addHook("onRequest", async (req) => void requireUser(req));
    scope.addContentTypeParser(["image/jpeg", "image/png", "image/webp"], { parseAs: "buffer", bodyLimit: MAX_UPLOAD_BYTES }, (_req, body, done) => done(null, body));
    scope.post("/v1/uploads", { bodyLimit: MAX_UPLOAD_BYTES }, async (req, reply) => {
      const user = requireUser(req);
      if (!Buffer.isBuffer(req.body)) throw badRequest("Send the photo as image/jpeg, image/png or image/webp");
      return noStore(reply).code(201).send(await files.save(user.id, req.body));
    });
  });

  app.get("/v1/files/:name", { config: { rateLimit: { max: 1500, timeWindow: "1 minute" } } }, async (req, reply) => {
    const { name } = parse(z.object({ name: z.string().max(60) }), req.params);
    const f = await files.open(name);
    return reply.type("image/webp").header("content-length", f.size).header("cache-control", "public, max-age=31536000, immutable").send(f.stream);
  });
}

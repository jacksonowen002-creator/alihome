import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { badRequest, forbidden, unauthorized } from "./errors.js";
import type { AuthUser, Role } from "../modules/auth/tokens.js";

declare module "fastify" {
  interface FastifyRequest {
    user?: AuthUser;
  }
}

/** Validates input with zod. Unknown keys are stripped; the first problems are returned to the client. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const r = schema.safeParse(data);
  if (!r.success) throw badRequest("Check the highlighted fields.", r.error.issues.slice(0, 5).map((i) => ({ field: i.path.join("."), message: i.message })));
  return r.data;
}

/** The signed-in user, or 401. Optionally restricted to roles. */
export function requireUser(req: FastifyRequest, ...roles: Role[]): AuthUser {
  if (!req.user) throw unauthorized();
  if (roles.length && !roles.includes(req.user.role)) throw forbidden();
  return req.user;
}

export const noStore = (reply: FastifyReply) => reply.header("cache-control", "no-store");

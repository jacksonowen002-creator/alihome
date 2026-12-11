import { isIP } from "node:net";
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

/** The visitor's IP for rate limits: from CLIENT_IP_HEADER when configured (first address), otherwise the socket's. */
export function clientIp(req: FastifyRequest, header?: string) {
  const raw = header ? req.headers[header] : undefined;
  const first = (Array.isArray(raw) ? raw[0] : raw)?.split(",")[0]?.trim();
  return first && isIP(first) ? first : req.ip;
}

export const noStore = (reply: FastifyReply) => reply.header("cache-control", "no-store");

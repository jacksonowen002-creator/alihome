import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Deps } from "../../deps.js";
import { badRequest, forbidden } from "../../lib/errors.js";
import { noStore, parse, requireUser } from "../../lib/http.js";
import { normalizeNgPhone } from "../../lib/phone.js";
import { createAuthService } from "./service.js";

export const REFRESH_COOKIE = "ah_rt";
const phone = z.string().max(20).transform((v, ctx) => normalizeNgPhone(v) ?? (ctx.addIssue({ code: "custom", message: "Enter a valid Nigerian mobile number" }), z.NEVER));
const role = z.enum(["customer", "provider"]);

/**
 * Cookie-authenticated endpoints need this header. A cross-site form can't send it, and a cross-site
 * fetch with it triggers a CORS preflight that only allowed origins pass (CSRF protection).
 */
function requireAppHeader(req: FastifyRequest) {
  if (req.headers["x-requested-with"] !== "alihome") throw forbidden("Missing app header");
}

export async function authRoutes(app: FastifyInstance, deps: Deps) {
  const auth = createAuthService(deps);
  const { config } = deps;
  const strict = { rateLimit: { max: 20, timeWindow: "15 minutes" } };

  const setRefresh = (reply: FastifyReply, token: string, expires: Date) =>
    reply.setCookie(REFRESH_COOKIE, token, {
      httpOnly: true,
      secure: config.isProd,
      sameSite: config.COOKIE_SAMESITE,
      path: "/v1/auth",
      domain: config.COOKIE_DOMAIN || undefined,
      expires,
    });

  app.post("/v1/auth/otp/request", { config: strict }, async (req, reply) => {
    const body = parse(z.object({ phone, role: role.default("customer") }), req.body);
    await auth.requestOtp(body.phone, body.role);
    return noStore(reply).code(202).send({ ok: true, message: "If the number can sign in, a code is on its way." });
  });

  app.post("/v1/auth/otp/verify", { config: strict }, async (req, reply) => {
    const body = parse(
      z.object({ phone, role: role.default("customer"), code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code"), name: z.string().trim().min(2).max(80).optional() }),
      req.body,
    );
    const s = await auth.verifyOtp(body, req.headers["user-agent"]);
    setRefresh(reply, s.refreshToken, s.refreshTokenExpiresAt);
    return noStore(reply).send({ user: s.user, accessToken: s.accessToken, accessTokenExpiresAt: s.accessTokenExpiresAt });
  });

  app.post("/v1/auth/refresh", { config: strict }, async (req, reply) => {
    requireAppHeader(req);
    const token = req.cookies[REFRESH_COOKIE];
    if (!token) throw badRequest("No session");
    try {
      const s = await auth.refresh(token, req.headers["user-agent"]);
      setRefresh(reply, s.refreshToken, s.refreshTokenExpiresAt);
      return noStore(reply).send({ user: s.user, accessToken: s.accessToken, accessTokenExpiresAt: s.accessTokenExpiresAt });
    } catch (e) {
      reply.clearCookie(REFRESH_COOKIE, { path: "/v1/auth", domain: config.COOKIE_DOMAIN || undefined });
      throw e;
    }
  });

  app.post("/v1/auth/logout", async (req, reply) => {
    requireAppHeader(req);
    await auth.logout(req.cookies[REFRESH_COOKIE]);
    reply.clearCookie(REFRESH_COOKIE, { path: "/v1/auth", domain: config.COOKIE_DOMAIN || undefined });
    return noStore(reply).send({ ok: true });
  });

  app.get("/v1/me", async (req, reply) => noStore(reply).send({ user: await auth.me(requireUser(req).id) }));
}

import { createHash } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Deps } from "../../deps.js";
import { badRequest, forbidden } from "../../lib/errors.js";
import { clientIp, noStore, parse, requireUser } from "../../lib/http.js";
import { normalizeNgPhone } from "../../lib/phone.js";
import type { AuthService } from "./service.js";

/**
 * One refresh cookie per role, so the customer app and the provider app can stay signed in side by side
 * in one browser (the demo is often tried that way).
 */
export const REFRESH_COOKIE = { customer: "ah_rt", provider: "ah_rt_p", admin: "ah_rt_a" } as const;
export const phone = z.string().max(20).transform((v, ctx) => normalizeNgPhone(v) ?? (ctx.addIssue({ code: "custom", message: "Enter a valid Nigerian mobile number" }), z.NEVER));
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email({ message: "Enter a valid email address" }));
const role = z.enum(["customer", "provider", "admin"]);
/** Exactly one of phone or email (errors keep the field name, so the form can show them in place). */
export const oneTarget = (v: { phone?: string; email?: string }, ctx: z.RefinementCtx) => {
  if (!v.phone === !v.email) ctx.addIssue({ code: "custom", path: [v.phone ? "email" : "phone"], message: v.phone ? "Use your phone number or your email, not both" : "Enter your phone number or email" });
};
/** Admins sign in with their email only (no SMS codes for the desk). */
const adminByEmail = (v: { role: string; phone?: string }, ctx: z.RefinementCtx) => {
  if (v.role === "admin" && v.phone) ctx.addIssue({ code: "custom", path: ["phone"], message: "Admins sign in with their email" });
};
const requestBody = z.object({ role: role.default("customer"), phone: phone.optional(), email: email.optional() }).superRefine(oneTarget).superRefine(adminByEmail);
const verifyBody = z
  .object({
    role: role.default("customer"),
    phone: phone.optional(),
    email: email.optional(),
    code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code"),
    name: z.string().trim().min(2).max(80).optional(),
    /** The main log in (role customer) only: which account on this phone or email to open. See `verifyOtp`. */
    account: z.enum(["any", "customer", "provider"]).optional(),
  })
  .superRefine(oneTarget)
  .superRefine(adminByEmail);
const roleQuery = z.object({ role: role.default("customer") });

/**
 * Cookie-authenticated endpoints need this header. A cross-site form can't send it, and a cross-site
 * fetch with it triggers a CORS preflight that only allowed origins pass (CSRF protection).
 */
function requireAppHeader(req: FastifyRequest) {
  if (req.headers["x-requested-with"] !== "alihome") throw forbidden("Missing app header");
}

export async function authRoutes(app: FastifyInstance, deps: Deps, auth: AuthService) {
  const { config } = deps;
  // Codes: 20 tries per 15 minutes per visitor (on top of the per-number limits in the service).
  const strict = { rateLimit: { max: 20, timeWindow: "15 minutes", keyGenerator: (req: FastifyRequest) => `otp:${clientIp(req, config.CLIENT_IP_HEADER)}` } };
  // Refresh: per session (hash of its cookie), so people behind one shared address don't use up each other's limit.
  const perSession = {
    rateLimit: {
      max: 30,
      timeWindow: "15 minutes",
      keyGenerator: (req: FastifyRequest) => {
        const { role: r } = roleQuery.safeParse(req.query).data ?? { role: "customer" as const };
        const token = req.cookies[REFRESH_COOKIE[r]];
        return token ? `rt:${createHash("sha256").update(token).digest("hex").slice(0, 32)}` : `rt-ip:${clientIp(req, config.CLIENT_IP_HEADER)}`;
      },
    },
  };

  const setRefresh = (reply: FastifyReply, r: keyof typeof REFRESH_COOKIE, token: string, expires: Date) =>
    reply.setCookie(REFRESH_COOKIE[r], token, {
      httpOnly: true,
      secure: config.isProd,
      sameSite: config.COOKIE_SAMESITE,
      path: "/v1/auth",
      domain: config.COOKIE_DOMAIN || undefined,
      expires,
    });

  app.post("/v1/auth/otp/request", { config: strict }, async (req, reply) => {
    const { role: r, ...t } = parse(requestBody, req.body);
    await auth.requestOtp(t.phone ? { phone: t.phone } : { email: t.email! }, r);
    return noStore(reply).code(202).send({ ok: true, message: `If the ${t.phone ? "number" : "email"} can sign in, a code is on its way.` });
  });

  app.post("/v1/auth/otp/verify", { config: strict }, async (req, reply) => {
    const body = parse(verifyBody, req.body);
    const s = await auth.verifyOtp(body.phone ? { ...body, phone: body.phone, email: undefined } : { ...body, email: body.email!, phone: undefined }, req.headers["user-agent"]);
    // The cookie of the account that was opened: the main log in can open a provider account.
    setRefresh(reply, s.user.role, s.refreshToken, s.refreshTokenExpiresAt);
    return noStore(reply).send({ user: s.user, accessToken: s.accessToken, accessTokenExpiresAt: s.accessTokenExpiresAt, canSwitch: s.canSwitch, created: s.created });
  });

  // `?role=provider` uses the provider app's cookie; the default is the customer's.
  app.post("/v1/auth/refresh", { config: perSession }, async (req, reply) => {
    requireAppHeader(req);
    const { role: r } = parse(roleQuery, req.query);
    const token = req.cookies[REFRESH_COOKIE[r]];
    if (!token) throw badRequest("No session");
    try {
      const s = await auth.refresh(token, r, req.headers["user-agent"]);
      setRefresh(reply, r, s.refreshToken, s.refreshTokenExpiresAt);
      return noStore(reply).send({ user: s.user, accessToken: s.accessToken, accessTokenExpiresAt: s.accessTokenExpiresAt, canSwitch: s.canSwitch });
    } catch (e) {
      reply.clearCookie(REFRESH_COOKIE[r], { path: "/v1/auth", domain: config.COOKIE_DOMAIN || undefined });
      throw e;
    }
  });

  // From the account in `?role=` to the person's other one (customer to provider, or back), without a new code.
  app.post("/v1/auth/switch", { config: perSession }, async (req, reply) => {
    requireAppHeader(req);
    const { role: r } = parse(roleQuery, req.query);
    const token = req.cookies[REFRESH_COOKIE[r]];
    if (!token) throw badRequest("No session");
    const s = await auth.switchAccount(token, r, req.headers["user-agent"]);
    reply.clearCookie(REFRESH_COOKIE[r], { path: "/v1/auth", domain: config.COOKIE_DOMAIN || undefined });
    setRefresh(reply, s.user.role, s.refreshToken, s.refreshTokenExpiresAt);
    return noStore(reply).send({ user: s.user, accessToken: s.accessToken, accessTokenExpiresAt: s.accessTokenExpiresAt, canSwitch: s.canSwitch });
  });

  app.post("/v1/auth/logout", async (req, reply) => {
    requireAppHeader(req);
    const { role: r } = parse(roleQuery, req.query);
    await auth.logout(req.cookies[REFRESH_COOKIE[r]]);
    reply.clearCookie(REFRESH_COOKIE[r], { path: "/v1/auth", domain: config.COOKIE_DOMAIN || undefined });
    return noStore(reply).send({ ok: true });
  });

  app.get("/v1/me", async (req, reply) => noStore(reply).send({ user: await auth.me(requireUser(req).id) }));
}

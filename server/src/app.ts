import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { sql } from "drizzle-orm";
import Fastify, { type FastifyServerOptions } from "fastify";
import type { Redis } from "ioredis";
import type { Config } from "./config.js";
import { createDb } from "./db/client.js";
import { openApiDocument } from "./docs.js";
import type { Deps } from "./deps.js";
import { Cache } from "./lib/cache.js";
import { HttpError } from "./lib/errors.js";
import { clientIp } from "./lib/http.js";
import { createRedis, MemoryKV, RedisKV } from "./lib/kv.js";
import { authRoutes } from "./modules/auth/routes.js";
import { createSms, type SmsSender } from "./modules/auth/sms.js";
import { createMail, type MailSender } from "./modules/auth/mail.js";
import { createTokenService } from "./modules/auth/tokens.js";
import { bookingRoutes } from "./modules/bookings/routes.js";
import { createBookingService } from "./modules/bookings/service.js";
import { catalogRoutes } from "./modules/catalog/routes.js";
import { attachRealtime } from "./modules/chat/realtime.js";
import { chatRoutes } from "./modules/chat/routes.js";
import { createChatService } from "./modules/chat/service.js";
import { meRoutes } from "./modules/me/routes.js";
import { createPaystack, type Paystack } from "./modules/payments/paystack.js";
import { paymentRoutes } from "./modules/payments/routes.js";
import { createPaymentService } from "./modules/payments/service.js";
import { startJobs } from "./jobs.js";
import { feedbackRoutes } from "./modules/feedback/routes.js";
import { createFeedbackService } from "./modules/feedback/service.js";
import { notificationRoutes } from "./modules/notifications/routes.js";
import { createNotificationService } from "./modules/notifications/service.js";

export async function buildApp(config: Config, overrides: { sms?: SmsSender; mail?: MailSender; paystack?: Paystack; logger?: FastifyServerOptions["logger"] } = {}) {
  const app = Fastify({
    logger: overrides.logger ?? {
      level: config.LOG_LEVEL,
      // Secrets never reach the logs.
      redact: ["req.headers.authorization", "req.headers.cookie", 'res.headers["set-cookie"]'],
      ...(config.isProd ? {} : { transport: { target: "pino-pretty", options: { singleLine: true } } }),
    },
    // Trust exactly as many proxy hops as are configured, so X-Forwarded-For can't be spoofed past them.
    trustProxy: (_addr: string, hop: number) => hop < config.TRUST_PROXY,
    bodyLimit: 64 * 1024,
    // Unknown JSON keys are ignored by the zod schemas; duplicate keys and prototype tricks are rejected here.
    onProtoPoisoning: "error",
    onConstructorPoisoning: "error",
    requestIdHeader: "x-request-id",
    genReqId: () => crypto.randomUUID(),
  });

  // Every route the app serves ("POST /v1/bookings/{id}"), so a test can check the docs cover them all.
  const routes: string[] = [];
  app.addHook("onRoute", (r) => {
    if (r.url.startsWith("/docs")) return;
    for (const m of [r.method].flat()) if (m !== "HEAD" && m !== "OPTIONS") routes.push(`${m} ${r.url.replace(/:(\w+)/g, "{$1}")}`);
  });

  const redis: Redis | undefined = config.REDIS_URL ? createRedis(config.REDIS_URL) : undefined;
  const kv = redis ? new RedisKV(redis) : new MemoryKV();
  const { pool, db } = createDb(config);
  const deps: Deps = {
    config,
    db,
    kv,
    cache: new Cache(kv),
    sms: overrides.sms ?? createSms(config, app.log),
    mail: overrides.mail ?? createMail(config, app.log),
    tokens: createTokenService(config),
    realtime: { toUsers: () => undefined },
    log: app.log,
  };

  await app.register(helmet, {
    // JSON API: nothing may be framed, scripted or embedded.
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: "same-site" },
    hsts: config.isProd ? { maxAge: 63_072_000, includeSubDomains: true, preload: true } : false,
  });
  await app.register(cors, {
    origin: config.corsOrigins,
    credentials: true,
    methods: ["GET", "POST", "PATCH", "DELETE"],
    allowedHeaders: ["authorization", "content-type", "x-requested-with", "x-request-id"],
    maxAge: 600,
  });
  await app.register(cookie);
  await app.register(rateLimit, {
    global: true,
    // After the auth hook (onRequest), so signed-in users are limited by account.
    hook: "preHandler",
    max: 300,
    timeWindow: "1 minute",
    ...(redis ? { redis, nameSpace: "rl:http:" } : {}),
    // Per user when signed in (shared IPs are common on Nigerian mobile networks), per IP otherwise.
    keyGenerator: (req) => (req.user ? `u:${req.user.id}` : `ip:${clientIp(req, config.CLIENT_IP_HEADER)}`),
    errorResponseBuilder: (_req, ctx) => new HttpError(429, "rate_limited", "Too many requests. Please slow down.", { retryAfterSeconds: Math.ceil(ctx.ttl / 1000) }),
  });

  // Reads the bearer token if present. Routes decide whether they need it (requireUser).
  app.addHook("onRequest", async (req) => {
    const h = req.headers.authorization;
    if (h?.startsWith("Bearer ")) req.user = await deps.tokens.verify(h.slice(7));
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) {
      if (err.status === 429 && (err.details as { retryAfterSeconds?: number })?.retryAfterSeconds) reply.header("retry-after", String((err.details as { retryAfterSeconds: number }).retryAfterSeconds));
      return reply.code(err.status).send({ error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) } });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status >= 400 && status < 500) return reply.code(status).send({ error: { code: "bad_request", message: status === 413 ? "Request is too large" : "Invalid request" } });
    req.log.error({ err }, "Unhandled error");
    return reply.code(500).send({ error: { code: "internal", message: "Something went wrong. Please try again." } });
  });
  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: { code: "not_found", message: "Not found" } }));

  // API docs with a progress report: staging and development only, never on the production API.
  if (!config.isProd || config.APP_ENV === "staging") {
    await app.register(swagger, { mode: "static", specification: { document: openApiDocument() as never } });
    await app.register(swaggerUi, {
      routePrefix: "/docs",
      uiConfig: { docExpansion: "none", deepLinking: true, persistAuthorization: true, tryItOutEnabled: true },
      // The page's own files only. (No upgrade-insecure-requests: staging is also reachable over plain http.)
      staticCSP: "default-src 'self'; base-uri 'self'; font-src 'self' data:; frame-ancestors 'none'; img-src 'self' data:; object-src 'none'; script-src 'self'; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; connect-src 'self'",
    });
  }

  app.get("/health", { config: { rateLimit: false } }, async () => ({ ok: true }));
  app.get("/ready", { config: { rateLimit: false } }, async (_req, reply) => {
    try {
      await db.execute(sql`select 1`);
      if (redis) await redis.ping();
      return { ok: true };
    } catch {
      return reply.code(503).send({ ok: false });
    }
  });

  const chat = createChatService(deps);
  await authRoutes(app, deps);
  await chatRoutes(app, deps, chat);
  await catalogRoutes(app, deps);
  await meRoutes(app, deps);
  const payments = createPaymentService(deps, overrides.paystack ?? createPaystack(config, app.log));
  const notes = createNotificationService(deps);
  const bookings = createBookingService(deps, chat, payments, notes);
  const feedback = createFeedbackService(deps, bookings);
  payments.attach(bookings);
  await bookingRoutes(app, bookings);
  await paymentRoutes(app, payments);
  await feedbackRoutes(app, feedback);
  await notificationRoutes(app, notes);
  const stopJobs = startJobs(deps, bookings, payments);

  const io = attachRealtime(app.server, deps, chat, redis);
  app.addHook("onClose", async () => {
    stopJobs();
    await io.close();
    await kv.close();
    await pool.end();
  });

  return { app, deps, bookings, payments, feedback, routes };
}

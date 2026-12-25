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
import { clientIp, requireUser } from "./lib/http.js";
import { createRedis, MemoryKV, RedisKV } from "./lib/kv.js";
import { unauthorized } from "./lib/errors.js";
import { Sessions } from "./lib/sessions.js";
import { fileRoutes } from "./modules/files/routes.js";
import { createFileService } from "./modules/files/service.js";
import { listingRoutes } from "./modules/listings/routes.js";
import { createListingService } from "./modules/listings/service.js";
import { supportRoutes } from "./modules/support/routes.js";
import { createSupportService } from "./modules/support/service.js";
import { adminRoutes } from "./modules/admin/routes.js";
import { createAdminService } from "./modules/admin/service.js";
import { authRoutes } from "./modules/auth/routes.js";
import { createAuthService } from "./modules/auth/service.js";
import { createSms, type SmsSender } from "./modules/auth/sms.js";
import { createMail, type MailSender } from "./modules/auth/mail.js";
import { createTokenService } from "./modules/auth/tokens.js";
import { bookingRoutes } from "./modules/bookings/routes.js";
import { createBookingService } from "./modules/bookings/service.js";
import { catalogRoutes } from "./modules/catalog/routes.js";
import { attachRealtime } from "./modules/chat/realtime.js";
import { chatRoutes } from "./modules/chat/routes.js";
import { createChatService } from "./modules/chat/service.js";
import { pushRoutes } from "./modules/push/routes.js";
import { createPushService, createWebPush, type PushSender } from "./modules/push/service.js";
import { meRoutes } from "./modules/me/routes.js";
import { createFlutterwave } from "./modules/payments/flutterwave.js";
import type { Gateway } from "./modules/payments/gateway.js";
import { createPaystack } from "./modules/payments/paystack.js";
import { paymentRoutes } from "./modules/payments/routes.js";
import { createPaymentService } from "./modules/payments/service.js";
import { createHousekeeping, startJobs } from "./jobs.js";
import { feedbackRoutes } from "./modules/feedback/routes.js";
import { createFeedbackService } from "./modules/feedback/service.js";
import { notificationRoutes } from "./modules/notifications/routes.js";
import { createNotificationService } from "./modules/notifications/service.js";

export async function buildApp(config: Config, overrides: { sms?: SmsSender; mail?: MailSender; gateway?: Gateway; push?: PushSender; logger?: FastifyServerOptions["logger"] } = {}) {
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
    push: createPushService({ db, log: app.log }, overrides.push ?? createWebPush(config)),
    config,
    db,
    kv,
    cache: new Cache(kv),
    sms: overrides.sms ?? createSms(config, app.log),
    mail: overrides.mail ?? createMail(config, app.log),
    tokens: createTokenService(config),
    realtime: { toUsers: () => undefined },
    sessions: new Sessions(kv, config),
    files: createFileService({ db, kv, config, log: app.log }),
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
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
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
    if (!h?.startsWith("Bearer ")) return;
    const user = await deps.tokens.verify(h.slice(7));
    // Suspended, deleted or signed out everywhere: tokens from before that stop working at once.
    if (await deps.sessions.revoked(user)) throw unauthorized();
    req.user = user;
  });

  // The whole desk is checked here too, so a new admin route can't be left open by mistake.
  app.addHook("onRequest", async (req) => {
    if (req.routeOptions.url?.startsWith("/v1/admin/")) requireUser(req, "admin");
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
  const auth = createAuthService(deps);
  await authRoutes(app, deps, auth);
  await fileRoutes(app, deps);
  await chatRoutes(app, deps, chat);
  await catalogRoutes(app, deps);
  await meRoutes(app, deps, auth);
  const notes = createNotificationService(deps);
  chat.onSerious = (names, reasons, threadId, kind) => notes.alertChat(names, reasons, threadId, kind);
  const payments = createPaymentService(deps, overrides.gateway ?? (config.PAYMENT_PROVIDER === "flutterwave" ? createFlutterwave(config, app.log) : createPaystack(config, app.log)), notes);
  const bookings = createBookingService(deps, chat, payments, notes);
  const feedback = createFeedbackService(deps, bookings, notes);
  payments.attach(bookings);
  await bookingRoutes(app, bookings);
  await paymentRoutes(app, payments);
  await feedbackRoutes(app, feedback);
  await notificationRoutes(app, notes);
  await pushRoutes(app, deps);
  const listings = createListingService(deps, notes);
  await listingRoutes(app, listings);
  const support = createSupportService(deps, notes);
  await supportRoutes(app, deps, support);
  const admin = createAdminService(deps, notes);
  await adminRoutes(app, deps, { admin, bookings, feedback, chat, payments, listings, support, notes });
  const housekeeping = createHousekeeping(deps);
  const stopJobs = startJobs(deps, { bookings, payments, feedback, notes, housekeeping });

  const io = attachRealtime(app.server, deps, chat, redis);
  app.addHook("onClose", async () => {
    stopJobs();
    await io.close();
    await kv.close();
    await pool.end();
  });

  return { app, deps, bookings, payments, feedback, admin, notes, housekeeping, routes };
}

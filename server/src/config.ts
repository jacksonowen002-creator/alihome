import { z } from "zod";
import { normalizeNgPhone } from "./lib/phone.js";

/**
 * Every setting comes from the environment and is validated once at start-up.
 * The process refuses to start with a missing or weak secret, so a bad deploy fails loudly.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  HOST: z.string().default("0.0.0.0"),
  /** Comma-separated list of allowed browser origins, e.g. https://alihome.ng,https://alihome.vercel.app */
  CORS_ORIGINS: z.string().default("http://127.0.0.1:4317,http://localhost:4317"),
  /** Number of proxies in front of the API (load balancer = 1). Needed for the real client IP in rate limits. */
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  /**
   * Staging behind the site's proxy (Vercel): the header carrying the visitor's IP, e.g. x-forwarded-for.
   * Used only to share rate limits fairly; anyone calling the API directly could set it, so per-number and
   * per-session limits stay in place. Leave empty when the API has its own proxy (TRUST_PROXY).
   */
  CLIENT_IP_HEADER: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim().toLowerCase() : undefined), z.string().regex(/^[a-z0-9-]+$/).optional()),

  DATABASE_URL: z.string().url(),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),
  /** Optional in development and tests. Required in production for shared rate limits, cache and chat across instances. */
  REDIS_URL: z.string().url().optional(),

  /** HS256 key for access tokens. At least 32 random bytes, e.g. `openssl rand -base64 48`. */
  JWT_SECRET: z.string().min(43, "JWT_SECRET must be at least 32 random bytes (base64)"),
  /** Mixed into OTP and refresh-token hashes so a database leak alone can't be used to check codes. */
  HASH_PEPPER: z.string().min(32),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(15 * 60),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  ADMIN_SESSION_HOURS: z.coerce.number().int().positive().max(72).default(12),
  /** Cookie domain for the refresh token, e.g. .alihome.ng. Leave empty to scope it to the API host. */
  COOKIE_DOMAIN: z.string().optional(),
  /**
   * lax when the site and the API share a registrable domain (alihome.ng + api.alihome.ng), which is the
   * production setup. none only for a cross-site preview; browsers that block third-party cookies won't keep it.
   */
  COOKIE_SAMESITE: z.enum(["lax", "strict", "none"]).default("lax"),

  /**
   * console: log codes (development and staging only). termii: send real SMS. off: there is no SMS account, so
   * sign-in codes go by email only and a phone number is told to use an email (allowed in production).
   */
  SMS_PROVIDER: z.enum(["console", "termii", "off"]).default("console"),
  TERMII_API_KEY: z.string().optional(),
  TERMII_SENDER_ID: z.string().optional(),
  TERMII_BASE_URL: z.string().url().default("https://api.ng.termii.com"),

  /** console: log codes (staging and development only). smtp: send real email (any SMTP service or the business mailbox). */
  MAIL_PROVIDER: z.enum(["console", "smtp"]).default("console"),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(465),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  /** Sender shown to people, e.g. "Alihome <no-reply@alihome.ng>". */
  MAIL_FROM: z.string().optional(),

  /** Public base URL of uploaded files (storage bucket). Booking photos must start with it. Unset: no photos accepted. */
  UPLOAD_PUBLIC_BASE: z.string().url().optional(),

  /** Where uploaded photos are kept. A Docker volume in production: it must survive deploys and be backed up. */
  UPLOAD_DIR: z.string().min(1).default(".uploads"),
  /** The website's address, for links in emails. */
  SITE_URL: z.string().url().default("https://alihome.ng").transform((u) => u.replace(/\/+$/, "")),

  /** Which payment provider takes the money. Only that one's keys and webhook address are used. */
  PAYMENT_PROVIDER: z.enum(["paystack", "flutterwave"]).default("paystack"),
  /** Paystack secret key. sk_test_ on staging, sk_live_ in production. Unset: checkout answers 503 "not switched on". */
  PAYSTACK_SECRET_KEY: z.string().regex(/^sk_(test|live)_[A-Za-z0-9]{20,}$/, "PAYSTACK_SECRET_KEY must look like sk_test_… or sk_live_…").optional(),
  PAYSTACK_BASE_URL: z.string().url().default("https://api.paystack.co"),
  /** The site page Paystack returns the customer to, e.g. https://www.alihome.ng/checkout. It calls /v1/payments/verify. */
  PAYSTACK_CALLBACK_URL: z.string().url().optional(),
  /**
   * Flutterwave v3 secret key. FLWSECK_TEST-… on staging, FLWSECK-… in production. Unset: checkout answers 503 "not
   * switched on". Live keys have two parts with a hyphen between them (FLWSECK-<32 characters>-<more>-X).
   */
  FLUTTERWAVE_SECRET_KEY: z.string().regex(/^FLWSECK(_TEST)?-[A-Za-z0-9]{16,}(-[A-Za-z0-9]+)*-X$/, "FLUTTERWAVE_SECRET_KEY must look like FLWSECK_TEST-…-X or FLWSECK-…-X").optional(),
  /** The "secret hash" typed into Flutterwave's dashboard (Settings, Webhooks). Flutterwave sends it with every webhook call. */
  FLUTTERWAVE_WEBHOOK_HASH: z.string().min(24, "FLUTTERWAVE_WEBHOOK_HASH must be at least 24 characters").max(200).optional(),
  FLUTTERWAVE_BASE_URL: z.string().url().default("https://api.flutterwave.com/v3"),
  /** The site page Flutterwave returns the customer to. Unset: SITE_URL + /checkout. It calls /v1/payments/verify. */
  FLUTTERWAVE_REDIRECT_URL: z.string().url().optional(),
  /** Push notifications: keys from `npx web-push generate-vapid-keys`. Unset: push is off, everything else works. Changing them signs every device out of push. */
  VAPID_PUBLIC_KEY: z.string().regex(/^[\w-]{87}$/, "VAPID_PUBLIC_KEY is not a VAPID public key").optional(),
  VAPID_PRIVATE_KEY: z.string().regex(/^[\w-]{43}$/, "VAPID_PRIVATE_KEY is not a VAPID private key").optional(),
  /** How often the background sweep runs (auto-release after 3 days, refund retries). 0 turns it off (tests). */
  JOBS_INTERVAL_SECONDS: z.coerce.number().int().min(0).default(60),

  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),

  /**
   * production: the live service. staging: a production build shown to the client before launch; it may
   * print codes in the log (no SMS account yet) and accept a fixed code for the seeded demo numbers.
   */
  APP_ENV: z.enum(["production", "staging"]).default("production"),
  /** Staging only. Comma-separated demo numbers that sign in with DEMO_CODE instead of an SMS. */
  DEMO_PHONES: z.string().optional(),
  DEMO_CODE: z
    .string()
    .regex(/^\d{6}$/, "DEMO_CODE must be 6 digits")
    .refine((c) => !/^(\d)\1{5}$/.test(c) && !["123456", "654321", "012345"].includes(c), "DEMO_CODE is too easy to guess")
    .optional(),
});

export type Config = z.infer<typeof schema> & { corsOrigins: string[]; isProd: boolean; demoPhones: Set<string> };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // An empty variable (e.g. `DEMO_CODE=` in a compose file) means "not set".
  const parsed = schema.safeParse(Object.fromEntries(Object.entries(env).filter(([, v]) => v !== "")));
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment:\n${lines}`);
  }
  const c = parsed.data;
  const isProd = c.NODE_ENV === "production";
  const staging = isProd && c.APP_ENV === "staging";
  const demoPhones = new Set<string>();
  for (const raw of (c.DEMO_PHONES ?? "").split(",").map((s) => s.trim()).filter(Boolean)) {
    const phone = normalizeNgPhone(raw);
    if (!phone) throw new Error(`Invalid environment:\n  DEMO_PHONES: ${raw} is not a Nigerian mobile number`);
    demoPhones.add(phone);
  }
  if (isProd) {
    const problems: string[] = [];
    if (!c.REDIS_URL) problems.push("REDIS_URL is required in production");
    if (c.SMS_PROVIDER === "console" && !staging) problems.push("SMS_PROVIDER=console is not allowed in production");
    if (c.SMS_PROVIDER === "termii" && (!c.TERMII_API_KEY || !c.TERMII_SENDER_ID)) problems.push("TERMII_API_KEY and TERMII_SENDER_ID are required");
    if (c.MAIL_PROVIDER === "console" && !staging) problems.push("MAIL_PROVIDER=console is not allowed in production");
    if (c.MAIL_PROVIDER === "smtp" && (!c.SMTP_HOST || !c.SMTP_USER || !c.SMTP_PASS || !c.MAIL_FROM)) problems.push("SMTP_HOST, SMTP_USER, SMTP_PASS and MAIL_FROM are required with MAIL_PROVIDER=smtp");
    // Staging must never take real money, and production must never run on test keys.
    if (c.PAYSTACK_SECRET_KEY?.startsWith("sk_live_") && staging) problems.push("A live Paystack key is not allowed on staging (use sk_test_)");
    if (c.PAYSTACK_SECRET_KEY?.startsWith("sk_test_") && !staging) problems.push("A test Paystack key is not allowed in production (use sk_live_)");
    if (!c.PAYSTACK_BASE_URL.startsWith("https://")) problems.push("PAYSTACK_BASE_URL must be https");
    if (c.FLUTTERWAVE_SECRET_KEY?.startsWith("FLWSECK-") && staging) problems.push("A live Flutterwave key is not allowed on staging (use FLWSECK_TEST-)");
    if (c.FLUTTERWAVE_SECRET_KEY?.startsWith("FLWSECK_TEST-") && !staging) problems.push("A test Flutterwave key is not allowed in production (use FLWSECK-)");
    if (!c.FLUTTERWAVE_BASE_URL.startsWith("https://")) problems.push("FLUTTERWAVE_BASE_URL must be https");
    // Without the hash every Flutterwave webhook is refused, and a payment is then only seen when the customer comes back to the site.
    if (c.PAYMENT_PROVIDER === "flutterwave" && c.FLUTTERWAVE_SECRET_KEY && !c.FLUTTERWAVE_WEBHOOK_HASH) problems.push("FLUTTERWAVE_WEBHOOK_HASH is required with FLUTTERWAVE_SECRET_KEY");
    if ((c.DEMO_CODE || demoPhones.size) && !staging) problems.push("DEMO_PHONES and DEMO_CODE are allowed only with APP_ENV=staging");
    if (problems.length) throw new Error(`Invalid production configuration:\n  ${problems.join("\n  ")}`);
  }
  if (!c.VAPID_PUBLIC_KEY !== !c.VAPID_PRIVATE_KEY) throw new Error("Invalid environment:\n  Set both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY, or neither");
  if (demoPhones.size && !c.DEMO_CODE) throw new Error("Invalid environment:\n  DEMO_CODE is required with DEMO_PHONES");
  return { ...c, isProd, demoPhones: c.DEMO_CODE ? demoPhones : new Set(), corsOrigins: c.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean) };
}

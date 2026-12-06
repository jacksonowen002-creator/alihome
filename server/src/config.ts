import { z } from "zod";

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
  /** Cookie domain for the refresh token, e.g. .alihome.ng. Leave empty to scope it to the API host. */
  COOKIE_DOMAIN: z.string().optional(),
  /**
   * lax when the site and the API share a registrable domain (alihome.ng + api.alihome.ng), which is the
   * production setup. none only for a cross-site preview; browsers that block third-party cookies won't keep it.
   */
  COOKIE_SAMESITE: z.enum(["lax", "strict", "none"]).default("lax"),

  /** console: log codes (development only). termii: send real SMS. */
  SMS_PROVIDER: z.enum(["console", "termii"]).default("console"),
  TERMII_API_KEY: z.string().optional(),
  TERMII_SENDER_ID: z.string().optional(),
  TERMII_BASE_URL: z.string().url().default("https://api.ng.termii.com"),

  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
});

export type Config = z.infer<typeof schema> & { corsOrigins: string[]; isProd: boolean };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment:\n${lines}`);
  }
  const c = parsed.data;
  const isProd = c.NODE_ENV === "production";
  if (isProd) {
    const problems: string[] = [];
    if (!c.REDIS_URL) problems.push("REDIS_URL is required in production");
    if (c.SMS_PROVIDER === "console") problems.push("SMS_PROVIDER=console is not allowed in production");
    if (c.SMS_PROVIDER === "termii" && (!c.TERMII_API_KEY || !c.TERMII_SENDER_ID)) problems.push("TERMII_API_KEY and TERMII_SENDER_ID are required");
    if (problems.length) throw new Error(`Invalid production configuration:\n  ${problems.join("\n  ")}`);
  }
  return { ...c, isProd, corsOrigins: c.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean) };
}

import { randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { io, type Socket } from "socket.io-client";
import { inject } from "vitest";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { MailSender } from "../src/modules/auth/mail.js";
import type { PushMessage, PushSender, PushTarget } from "../src/modules/push/service.js";
import type { SmsSender } from "../src/modules/auth/sms.js";

export const ORIGIN = "http://127.0.0.1:4317";

/** Captures codes instead of sending SMS. */
export class TestSms implements SmsSender {
  sent: { phone: string; code: string }[] = [];
  async sendOtp(phone: string, code: string) {
    this.sent.push({ phone, code });
  }
  last(phone: string) {
    return this.sent.filter((s) => s.phone === phone).at(-1)?.code;
  }
}

/** Captures codes instead of sending email. */
export class TestMail implements MailSender {
  sent: { email: string; code: string }[] = [];
  notices: { email: string; subject: string; text: string }[] = [];
  async sendNotice(email: string, subject: string, text: string) {
    this.notices.push({ email, subject, text });
  }
  async sendOtp(email: string, code: string) {
    this.sent.push({ email, code });
  }
  last(email: string) {
    return this.sent.filter((s) => s.email === email).at(-1)?.code;
  }
}

/** Captures pushes instead of calling the browsers' push services. */
export class TestPush implements PushSender {
  publicKey = "test-key";
  sent: (PushMessage & { endpoint: string })[] = [];
  gone = new Set<string>();
  async send(to: PushTarget, message: PushMessage) {
    if (this.gone.has(to.endpoint)) return "gone" as const;
    this.sent.push({ endpoint: to.endpoint, ...message });
    return "ok" as const;
  }
}

export async function resetDb() {
  const pool = new pg.Pool({ connectionString: inject("databaseUrl"), max: 1 });
  await pool.query("truncate support_tickets, uploads, admin_log, app_settings, provider_applications, messages, threads, refresh_tokens, otp_codes, users, categories restart identity cascade");
  await pool.end();
}

export async function sql(text: string, params: unknown[] = []) {
  const pool = new pg.Pool({ connectionString: inject("databaseUrl"), max: 1 });
  try {
    return (await pool.query(text, params)).rows;
  } finally {
    await pool.end();
  }
}

/** A running API on a random port, with an in-memory KV (fresh counters per server). */
export async function startServer(env: Record<string, string> = {}) {
  const config = loadConfig({
    NODE_ENV: "test",
    DATABASE_URL: inject("databaseUrl"),
    JWT_SECRET: randomBytes(48).toString("base64"),
    HASH_PEPPER: randomBytes(32).toString("hex"),
    CORS_ORIGINS: ORIGIN,
    LOG_LEVEL: "silent",
    // Tests run the sweep by hand (bookings.releaseDue, payments.flushRefunds).
    JOBS_INTERVAL_SECONDS: "0",
    UPLOAD_DIR: join(tmpdir(), "alihome-test-uploads"),
    ...env,
  });
  const sms = new TestSms();
  const mail = new TestMail();
  const push = new TestPush();
  const { app, deps, bookings, payments, feedback, notes, housekeeping, routes } = await buildApp(config, { sms, mail, push, logger: false });
  await app.listen({ port: 0, host: "127.0.0.1" });
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;

  const call = async (method: string, path: string, opts: { body?: unknown; token?: string; headers?: Record<string, string> } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
        ...opts.headers,
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
  };

  /** Signs in through the real OTP flow. Returns the access token, user and refresh cookie. */
  const signIn = async (phone: string, role: "customer" | "provider" = "customer", name = "Test User") => {
    const r1 = await call("POST", "/v1/auth/otp/request", { body: { phone, role } });
    if (r1.status !== 202) throw new Error(`otp request ${r1.status} ${JSON.stringify(r1.body)}`);
    const e164 = `+234${phone.replace(/^0/, "")}`;
    const code = sms.last(e164);
    if (!code) throw new Error(`no code for ${e164}`);
    const r2 = await call("POST", "/v1/auth/otp/verify", { body: { phone, role, code, name } });
    if (r2.status !== 200) throw new Error(`verify ${r2.status} ${JSON.stringify(r2.body)}`);
    const cookie = r2.headers.get("set-cookie")!.split(";")[0]!;
    return { token: r2.body.accessToken as string, user: r2.body.user as { id: string; role: string; name: string }, cookie };
  };

  /** Uploads a photo and returns its link. */
  const upload = async (token: string, image: Buffer, type = "image/png") => {
    const res = await fetch(base + "/v1/uploads", { method: "POST", headers: { "content-type": type, authorization: `Bearer ${token}` }, body: new Uint8Array(image) });
    return { status: res.status, body: (await res.json()) as { url: string; error?: { code: string; message: string } } };
  };

  const socket = (token?: string) =>
    new Promise<Socket>((resolve, reject) => {
      const s = io(base, { path: "/realtime", auth: token ? { token } : {}, transports: ["websocket"], reconnection: false, extraHeaders: { origin: ORIGIN } });
      s.once("connect", () => resolve(s));
      s.once("connect_error", (e) => reject(e));
    });

  /** Signs in a customer by email (new accounts are created with `name`). */
  const signInEmail = async (email: string, name = "Test User") => {
    const r1 = await call("POST", "/v1/auth/otp/request", { body: { email } });
    if (r1.status !== 202) throw new Error(`otp request ${r1.status} ${JSON.stringify(r1.body)}`);
    const code = mail.last(email.trim().toLowerCase());
    if (!code) throw new Error(`no code for ${email}`);
    const r2 = await call("POST", "/v1/auth/otp/verify", { body: { email, code, name } });
    if (r2.status !== 200) throw new Error(`verify ${r2.status} ${JSON.stringify(r2.body)}`);
    const cookie = r2.headers.get("set-cookie")!.split(";")[0]!;
    return { token: r2.body.accessToken as string, user: r2.body.user as { id: string; role: string; name: string; email: string | null; phone: string | null }, cookie };
  };

  return { app, deps, bookings, payments, feedback, notes, housekeeping, routes, base, sms, mail, push, call, signIn, signInEmail, socket, upload, close: () => app.close() };
}

export const next = <T = unknown>(s: Socket, event: string, ms = 3000) =>
  new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`no ${event} within ${ms}ms`)), ms);
    s.once(event, (d: T) => {
      clearTimeout(t);
      resolve(d);
    });
  });

/** Resolves true if the event does NOT arrive within the window. */
export const silent = (s: Socket, event: string, ms = 600) =>
  new Promise<boolean>((resolve) => {
    const t = setTimeout(() => resolve(true), ms);
    s.once(event, () => {
      clearTimeout(t);
      resolve(false);
    });
  });

/** Inserts a provider account directly (providers are created by admin approval in a later milestone). */
export async function createProvider(phone = "+2348125560193", name = "Emeka Nwosu") {
  const [row] = await sql("insert into users (role, phone, name) values ('provider', $1, $2) returning id", [phone, name]);
  return row.id as string;
}

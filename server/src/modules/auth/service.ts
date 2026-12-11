import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { Deps } from "../../deps.js";
import { otpCodes, refreshTokens, users } from "../../db/schema.js";
import { keyedHash, opaqueToken, otpCode, sameHash } from "../../lib/crypto.js";
import { HttpError, tooMany, unauthorized } from "../../lib/errors.js";
import { maskPhone } from "../../lib/phone.js";
import { maskEmail } from "./mail.js";
import type { Role } from "./tokens.js";

const OTP_TTL_MS = 10 * 60_000;
const OTP_MAX_ATTEMPTS = 5;
/** One code per minute and five per hour for a phone or email; a daily cap across all of them limits SMS-pumping costs. */
const PER_MINUTE = 1;
const PER_HOUR = 5;
const DAILY_CAP = 5_000;

/** Where the code goes: a phone (E.164) or an email (lower case). Exactly one. */
export type Target = { phone: string; email?: undefined } | { email: string; phone?: undefined };
const label = (t: Target) => (t.phone ? { phone: maskPhone(t.phone) } : { email: maskEmail(t.email!) });
/** Codes, throttles and accounts are keyed by this. Emails can't contain ":" in the local-part we accept, phones never do. */
const keyOf = (t: Target) => (t.phone ? t.phone : `email:${t.email}`);

export type PublicUser = { id: string; role: Role; name: string; phone: string | null; email: string | null; avatarUrl: string | null };
const toPublic = (u: typeof users.$inferSelect): PublicUser => ({ id: u.id, role: u.role, name: u.name, phone: u.phone, email: u.email, avatarUrl: u.avatarUrl });

export function createAuthService(deps: Deps) {
  const { db, kv, config, sms, mail, tokens, log } = deps;
  const hashCode = (t: Target, role: Role, code: string) => keyedHash(config.HASH_PEPPER, "otp", keyOf(t), role, code);
  const codeFor = (t: Target) => (t.phone ? eq(otpCodes.phone, t.phone) : eq(otpCodes.email, t.email!));
  /** A phone account, or an account whose email was verified (an email typed at checkout doesn't sign anyone in). */
  const userFor = (t: Target, role: Role) =>
    db.query.users.findFirst({ where: t.phone ? and(eq(users.phone, t.phone), eq(users.role, role)) : and(eq(users.email, t.email!), isNotNull(users.emailVerifiedAt), eq(users.role, role)) });
  const hashToken = (token: string) => keyedHash(config.HASH_PEPPER, "refresh", token);

  async function throttle(t: Target, role: Role) {
    const base = `otp:${role}:${keyOf(t)}`;
    if ((await kv.incr(`${base}:m`, 60)) > PER_MINUTE) throw tooMany("Please wait a minute before asking for another code.", 60);
    if ((await kv.incr(`${base}:h`, 3600)) > PER_HOUR) throw tooMany(`Too many codes for this ${t.phone ? "number" : "email"}. Try again in an hour.`, 3600);
    if ((await kv.incr(`otp:day:${new Date().toISOString().slice(0, 10)}`, 86_400)) > DAILY_CAP) {
      log.error("Daily OTP cap reached");
      throw new HttpError(503, "unavailable", "Sign-in codes are paused. Please try again later.");
    }
  }

  async function issueSession(user: typeof users.$inferSelect, userAgent: string | undefined, familyId: string = randomUUID()) {
    const refresh = opaqueToken();
    const expiresAt = new Date(Date.now() + config.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
    await db.insert(refreshTokens).values({ userId: user.id, familyId, tokenHash: hashToken(refresh), expiresAt, userAgent: userAgent?.slice(0, 200) });
    const access = await tokens.sign({ id: user.id, role: user.role });
    return { user: toPublic(user), accessToken: access.token, accessTokenExpiresAt: access.expiresAt, refreshToken: refresh, refreshTokenExpiresAt: expiresAt };
  }

  return {
    /**
     * Sends a code by SMS or email. Always looks the same to the caller whether or not an account exists, so
     * numbers and emails can't be enumerated. Providers get a code only if their account exists (they apply first).
     */
    async requestOtp(t: Target, role: Exclude<Role, "admin">) {
      // Staging without an SMS or email account: say so, instead of a code that never arrives. Demo numbers still work.
      // (Development keeps logging codes; production refuses console senders at startup.)
      const demoPhone = !!t.phone && config.demoPhones.has(t.phone);
      if (config.APP_ENV === "staging" && !demoPhone) {
        if (t.phone && config.SMS_PROVIDER === "console") throw new HttpError(503, "sms_unavailable", "Sign-in by SMS isn't switched on yet. Please use your email.");
        if (t.email && config.MAIL_PROVIDER === "console") throw new HttpError(503, "email_unavailable", "Sign-in by email is being set up. Please try again later.");
      }
      await throttle(t, role);
      // Unknown provider: store a code that is never sent, so checking a code behaves exactly as for a real
      // account (same "wrong code, N tries left" answers) and can't reveal which numbers have provider accounts.
      const unknown = role === "provider" && !(await userFor(t, role));
      if (unknown) log.info(label(t), "OTP requested for unknown provider");
      // Staging demo numbers use the fixed DEMO_CODE (config refuses this outside staging and development).
      const demo = !unknown && !!t.phone && config.demoPhones.has(t.phone) && config.DEMO_CODE;
      const code = demo || otpCode();
      await db.transaction(async (tx) => {
        // Only the newest code works.
        await tx.update(otpCodes).set({ consumedAt: new Date() }).where(and(codeFor(t), eq(otpCodes.role, role), isNull(otpCodes.consumedAt)));
        await tx.insert(otpCodes).values({ phone: t.phone ?? null, email: t.email ?? null, role, codeHash: hashCode(t, role, code), expiresAt: new Date(Date.now() + OTP_TTL_MS) });
      });
      if (unknown) return;
      if (demo) log.info(label(t), "Demo number: fixed code, no SMS");
      else if (t.phone) await sms.sendOtp(t.phone, code);
      else await mail.sendOtp(t.email!, code);
    },

    async verifyOtp(input: Target & { role: Exclude<Role, "admin">; code: string; name?: string }, userAgent?: string) {
      const { role, code } = input;
      const t: Target = input.phone ? { phone: input.phone } : { email: input.email! };
      const expired = () => new HttpError(400, "code_expired", "This code has expired or a newer one was sent. Tap Resend to get a new code.");
      const locked = () => new HttpError(400, "code_locked", "Too many wrong tries. Tap Resend to get a new code.");
      const row = await db.query.otpCodes.findFirst({
        where: and(codeFor(t), eq(otpCodes.role, role), isNull(otpCodes.consumedAt), gt(otpCodes.expiresAt, new Date())),
        orderBy: desc(otpCodes.createdAt),
      });
      if (!row) throw expired();
      // Count the attempt atomically before comparing, so parallel guesses can't exceed the limit.
      const counted = await db
        .update(otpCodes)
        .set({ attempts: sql`${otpCodes.attempts} + 1` })
        .where(and(eq(otpCodes.id, row.id), isNull(otpCodes.consumedAt), lt(otpCodes.attempts, OTP_MAX_ATTEMPTS)))
        .returning({ attempts: otpCodes.attempts });
      if (!counted.length) throw locked();
      if (!sameHash(row.codeHash, hashCode(t, role, code))) {
        const left = OTP_MAX_ATTEMPTS - counted[0]!.attempts;
        if (left <= 0) throw locked();
        throw new HttpError(400, "code_wrong", `That code isn't right. Check the latest code we sent: ${left} ${left === 1 ? "try" : "tries"} left.`, { triesLeft: left });
      }
      let user = await userFor(t, role);
      // Ask for a name before using up the code, so a new customer can retry with it.
      if (!user && !input.name) throw new HttpError(400, "name_required", "Tell us your name to create your account.");
      // Consume atomically: two parallel requests with the same code can't both sign in.
      const used = await db.update(otpCodes).set({ consumedAt: new Date() }).where(and(eq(otpCodes.id, row.id), isNull(otpCodes.consumedAt))).returning({ id: otpCodes.id });
      if (!used.length) throw expired();
      if (!user) {
        if (role !== "customer") throw expired();
        // The code proves the email, so the new account's email is verified.
        const values = t.phone ? { role, phone: t.phone, name: input.name! } : { role, email: t.email!, emailVerifiedAt: new Date(), name: input.name! };
        [user] = await db.insert(users).values(values).onConflictDoNothing().returning();
        user ??= await userFor(t, role);
      }
      if (!user) throw expired();
      if (user.status === "suspended") throw new HttpError(403, "suspended", "This account is suspended. Contact Alihome support.");
      return issueSession(user, userAgent);
    },

    /** Rotates the refresh token. A token that was already rotated means it was copied: the whole sign-in is revoked. */
    async refresh(token: string, role: Exclude<Role, "admin">, userAgent?: string) {
      const row = await db.query.refreshTokens.findFirst({ where: eq(refreshTokens.tokenHash, hashToken(token)) });
      if (!row || row.revokedAt || row.expiresAt <= new Date()) throw unauthorized();
      if (row.rotatedAt) {
        await db.update(refreshTokens).set({ revokedAt: new Date() }).where(and(eq(refreshTokens.familyId, row.familyId), isNull(refreshTokens.revokedAt)));
        log.warn({ userId: row.userId, familyId: row.familyId }, "Refresh token reuse detected; session family revoked");
        throw unauthorized();
      }
      const user = await db.query.users.findFirst({ where: eq(users.id, row.userId) });
      // A cookie only refreshes the role it was issued for (checked before rotating, so a mix-up doesn't end the session).
      if (!user || user.status === "suspended" || user.role !== role) throw unauthorized();
      const claimed = await db.update(refreshTokens).set({ rotatedAt: new Date() }).where(and(eq(refreshTokens.id, row.id), isNull(refreshTokens.rotatedAt))).returning({ id: refreshTokens.id });
      if (!claimed.length) throw unauthorized();
      return issueSession(user, userAgent, row.familyId);
    },

    async logout(token: string | undefined) {
      if (!token) return;
      const row = await db.query.refreshTokens.findFirst({ where: eq(refreshTokens.tokenHash, hashToken(token)) });
      if (row) await db.update(refreshTokens).set({ revokedAt: new Date() }).where(and(eq(refreshTokens.familyId, row.familyId), isNull(refreshTokens.revokedAt)));
    },

    async me(userId: string) {
      const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
      if (!u) throw unauthorized();
      return toPublic(u);
    },
  };
}
export type AuthService = ReturnType<typeof createAuthService>;

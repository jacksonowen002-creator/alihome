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
const targetOf = (key: string): Target => (key.startsWith("email:") ? { email: key.slice(6) } : { phone: key });

export type PublicUser = { id: string; role: Role; name: string; phone: string | null; email: string | null; avatarUrl: string | null; prefs: { email: boolean; offers: boolean }; available: boolean; days: boolean[]; since: string };
export const toPublic = (u: typeof users.$inferSelect): PublicUser => ({
  id: u.id,
  role: u.role,
  name: u.name,
  phone: u.phone,
  email: u.email,
  avatarUrl: u.avatarUrl,
  prefs: { email: u.prefs.email !== false, offers: u.prefs.offers !== false },
  available: u.available,
  days: u.prefs.days ?? [true, true, true, true, true, true, true],
  since: u.createdAt.toISOString(),
});

const REFRESH_GRACE_MS = 60_000;

export function createAuthService(deps: Deps) {
  const { db, kv, config, sms, mail, tokens, log } = deps;
  /** `subject` ties a code to what it was asked for: signing in, or changing one account's phone or email. */
  const hashCode = (t: Target, role: Role, code: string, subject = "") => keyedHash(config.HASH_PEPPER, "otp", keyOf(t), role, ...(subject ? [subject] : []), code);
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

  /**
   * Whether this session can move to the person's other account without a new code: a customer to their provider
   * account when the phone or email they logged in with has one, a provider to their customer account (made on the
   * way when there is none). Only the phone or email the code was sent to counts: another one saved on the account
   * was never proved by the person using this session.
   */
  async function switchable(user: typeof users.$inferSelect, proved: string | null | undefined) {
    if (!proved || user.role === "admin") return false;
    const t = targetOf(proved);
    // Changed their phone or email since logging in: the proof no longer says anything about this account.
    if (t.phone ? user.phone !== t.phone : user.email !== t.email || !user.emailVerifiedAt) return false;
    const other = await userFor(t, user.role === "customer" ? "provider" : "customer");
    return other ? other.status !== "suspended" : user.role === "provider";
  }

  async function issueSession(user: typeof users.$inferSelect, userAgent: string | undefined, familyId: string = randomUUID(), until?: Date, proved?: string | null) {
    const refresh = opaqueToken();
    // The admin desk keeps short sessions: sign in again ADMIN_SESSION_HOURS after signing in, however active.
    const expiresAt = until ?? new Date(Date.now() + (user.role === "admin" ? config.ADMIN_SESSION_HOURS * 3_600_000 : config.REFRESH_TOKEN_TTL_DAYS * 86_400_000));
    await db.insert(refreshTokens).values({ userId: user.id, familyId, tokenHash: hashToken(refresh), expiresAt, userAgent: userAgent?.slice(0, 200), proved: proved ?? null });
    const access = await tokens.sign({ id: user.id, role: user.role });
    return { user: toPublic(user), accessToken: access.token, accessTokenExpiresAt: access.expiresAt, refreshToken: refresh, refreshTokenExpiresAt: expiresAt, canSwitch: await switchable(user, proved) };
  }

  const expired = () => new HttpError(400, "code_expired", "This code has expired or a newer one was sent. Tap Resend to get a new code.");

  /** Says so when the server can't send to this target yet, instead of a code that never arrives. */
  function assertCanSend(t: Target) {
    // Launched without an SMS account: codes go by email only, in production too.
    if (t.phone && config.SMS_PROVIDER === "off") throw new HttpError(503, "sms_unavailable", "Codes by SMS aren't switched on yet. Please use your email.");
    if (config.APP_ENV !== "staging") return;
    if (t.phone && config.SMS_PROVIDER === "console") throw new HttpError(503, "sms_unavailable", "Codes by SMS aren't switched on yet. Please use your email.");
    if (t.email && config.MAIL_PROVIDER === "console") throw new HttpError(503, "email_unavailable", "Codes by email are being set up. Please try again later.");
  }

  /** The mail server can't be reached: say what to do, instead of "something went wrong". */
  const emailCode = (email: string, code: string) =>
    mail.sendOtp(email, code).catch((err) => {
      log.error({ err, email: maskEmail(email) }, "Sign-in email failed");
      throw new HttpError(503, "email_unavailable", "We couldn't send the email just now. Please try again in a minute.");
    });

  /** Stores a code; only the newest one works. */
  const storeCode = (t: Target, role: Role, codeHash: string) =>
    db.transaction(async (tx) => {
      await tx.update(otpCodes).set({ consumedAt: new Date() }).where(and(codeFor(t), eq(otpCodes.role, role), isNull(otpCodes.consumedAt)));
      await tx.insert(otpCodes).values({ phone: t.phone ?? null, email: t.email ?? null, role, codeHash, expiresAt: new Date(Date.now() + OTP_TTL_MS) });
    });

  /** Checks a code against the newest one, counting the try. Returns its row id (not used up yet). */
  async function matchCode(t: Target, role: Role, code: string, subject = "") {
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
    if (!sameHash(row.codeHash, hashCode(t, role, code, subject))) {
      const left = OTP_MAX_ATTEMPTS - counted[0]!.attempts;
      if (left <= 0) throw locked();
      throw new HttpError(400, "code_wrong", `That code isn't right. Check the latest code we sent: ${left} ${left === 1 ? "try" : "tries"} left.`, { triesLeft: left });
    }
    return row.id;
  }

  /** Uses the code up: two parallel requests with the same code can't both pass. */
  async function useCode(id: string) {
    const used = await db.update(otpCodes).set({ consumedAt: new Date() }).where(and(eq(otpCodes.id, id), isNull(otpCodes.consumedAt))).returning({ id: otpCodes.id });
    if (!used.length) throw expired();
  }

  return {
    /** A signed-in person adds or changes their phone or email: the code goes to the new one. */
    async requestContact(user: { id: string; role: Role }, t: Target) {
      assertCanSend(t);
      await throttle(t, user.role);
      const code = otpCode();
      await storeCode(t, user.role, hashCode(t, user.role, code, `contact:${user.id}`));
      if (t.phone) await sms.sendOtp(t.phone, code);
      else await emailCode(t.email!, code);
    },

    async verifyContact(user: { id: string; role: Role }, t: Target, code: string) {
      await useCode(await matchCode(t, user.role, code, `contact:${user.id}`));
      // Told only after proving the phone or email is theirs, so this can't be used to look up accounts.
      const taken = await userFor(t, user.role);
      if (taken && taken.id !== user.id) throw new HttpError(409, "conflict", `Another account already uses this ${t.phone ? "number" : "email"}.`);
      const before = await db.query.users.findFirst({ where: eq(users.id, user.id) });
      const [u] = await db
        .update(users)
        .set({ ...(t.phone ? { phone: t.phone } : { email: t.email!, emailVerifiedAt: new Date() }), updatedAt: new Date() })
        .where(eq(users.id, user.id))
        .returning();
      if (!u) throw unauthorized();
      // A warning to the old email, in case someone else is using the account.
      if (before?.email && before.emailVerifiedAt && (t.phone || before.email !== t.email))
        void mail
          .sendNotice?.(before.email, "Your Alihome sign-in details changed", `Hi ${u.name.split(" ")[0]},\n\nThe ${t.phone ? "phone number" : "email"} on your Alihome account was changed to ${t.phone ? maskPhone(t.phone) : maskEmail(t.email!)}.\n\nIf this wasn't you, contact Alihome support right away.`)
          .catch((err) => log.error({ err }, "Contact change notice failed"));
      return toPublic(u);
    },

    /**
     * Sends a code by SMS or email. Always looks the same to the caller whether or not an account exists, so
     * numbers and emails can't be enumerated. Providers get a code only if their account exists (they apply first).
     */
    async requestOtp(t: Target, role: Role) {
      // Staging without an SMS or email account: say so, instead of a code that never arrives. Demo numbers still work.
      // (Development keeps logging codes; production refuses console senders at startup.)
      const demoPhone = !!t.phone && config.demoPhones.has(t.phone);
      if (!demoPhone) assertCanSend(t);
      await throttle(t, role);
      // Unknown provider or admin: store a code that is never sent, so checking a code behaves exactly as for a real
      // account (same "wrong code, N tries left" answers) and can't reveal which numbers have provider or admin accounts.
      const unknown = role !== "customer" && !(await userFor(t, role));
      if (unknown) log.info(label(t), `OTP requested for unknown ${role}`);
      // Staging demo numbers use the fixed DEMO_CODE (config refuses this outside staging and development).
      const demo = !unknown && !!t.phone && config.demoPhones.has(t.phone) && config.DEMO_CODE;
      const code = demo || otpCode();
      await storeCode(t, role, hashCode(t, role, code));
      if (unknown) return;
      if (demo) log.info(label(t), "Demo number: fixed code, no SMS");
      else if (t.phone) await sms.sendOtp(t.phone, code);
      else await emailCode(t.email!, code);
    },

    /**
     * `account` is for the site's main log in (role customer), which people with either kind of account use:
     * "any" opens the provider account on this phone or email when that is the only one, and asks which to open
     * (`choose_account`, before the code is used up, so the same code works for the answer) when there are both;
     * "provider" and "customer" are that answer. Without it only a customer account is opened, as before.
     * The code proves the phone or email is theirs, which is all the provider log in asks for too, and nothing
     * about a provider account is told before the code is right.
     */
    async verifyOtp(input: Target & { role: Role; code: string; name?: string; account?: "any" | "customer" | "provider" }, userAgent?: string) {
      const { role, code } = input;
      const t: Target = input.phone ? { phone: input.phone } : { email: input.email! };
      const codeId = await matchCode(t, role, code);
      let user = await userFor(t, role);
      if (role === "customer" && (input.account === "any" || input.account === "provider")) {
        const provider = await userFor(t, "provider");
        if (input.account === "provider" && !provider) throw new HttpError(409, "conflict", `There is no provider account with this ${t.phone ? "number" : "email"}.`);
        // A suspended provider account is never offered next to a customer account; alone, it answers "suspended" below.
        if (provider && user && input.account === "any" && provider.status !== "suspended")
          throw new HttpError(409, "choose_account", `This ${t.phone ? "number" : "email"} has a provider account and a customer account. Choose which one to open.`);
        if (provider && (input.account === "provider" || !user)) user = provider;
      }
      // Ask for a name before using up the code, so a new customer can retry with it.
      if (!user && !input.name) throw new HttpError(400, "name_required", "Tell us your name to create your account.");
      await useCode(codeId);
      let created = false;
      if (!user) {
        if (role !== "customer") throw expired();
        // The code proves the email, so the new account's email is verified.
        const values = t.phone ? { role, phone: t.phone, name: input.name! } : { role, email: t.email!, emailVerifiedAt: new Date(), name: input.name! };
        [user] = await db.insert(users).values(values).onConflictDoNothing().returning();
        created = !!user;
        user ??= await userFor(t, role);
      }
      if (!user) throw expired();
      if (user.status === "suspended") throw new HttpError(403, "suspended", "This account is suspended. Contact Alihome support.");
      return { ...(await issueSession(user, userAgent, undefined, undefined, role === "admin" ? null : keyOf(t))), created };
    },

    /**
     * Moves a signed-in customer to their provider account, or a provider to their customer account, without a new
     * code: the log in already proved the phone or email, and the main log in would have opened either account with
     * it. Ends the session it came from (one account at a time in a browser). A provider without a customer account
     * gets one, as the log in would have made it; a customer without a provider account is told so.
     */
    async switchAccount(token: string, role: Role, userAgent?: string) {
      const again = () => new HttpError(409, "login_again", "Please log in again to switch accounts.");
      const row = await db.query.refreshTokens.findFirst({ where: eq(refreshTokens.tokenHash, hashToken(token)) });
      if (!row || row.revokedAt || row.expiresAt <= new Date()) throw unauthorized();
      // Only the session's newest cookie (or the one before it, for the minute a reload may still send it).
      if (row.rotatedAt && Date.now() - row.rotatedAt.getTime() >= REFRESH_GRACE_MS) throw unauthorized();
      const user = await db.query.users.findFirst({ where: eq(users.id, row.userId) });
      if (!user || user.status === "suspended" || user.role !== role || role === "admin") throw unauthorized();
      if (!row.proved) throw again();
      const t = targetOf(row.proved);
      if (t.phone ? user.phone !== t.phone : user.email !== t.email || !user.emailVerifiedAt) throw again();
      const to: Role = role === "customer" ? "provider" : "customer";
      let other = await userFor(t, to);
      if (!other && to === "provider") throw new HttpError(404, "no_provider_account", `There is no provider account with this ${t.phone ? "number" : "email"}.`);
      if (!other) {
        const values = t.phone ? { role: to, phone: t.phone, name: user.name } : { role: to, email: t.email!, emailVerifiedAt: new Date(), name: user.name };
        [other] = await db.insert(users).values(values).onConflictDoNothing().returning();
        other ??= await userFor(t, to);
      }
      if (!other) throw again();
      if (other.status === "suspended") throw new HttpError(403, "suspended", `Your ${to} account is suspended. Contact Alihome support.`);
      await db.update(refreshTokens).set({ revokedAt: new Date() }).where(and(eq(refreshTokens.familyId, row.familyId), isNull(refreshTokens.revokedAt)));
      return issueSession(other, userAgent, undefined, undefined, row.proved);
    },

    /**
     * Rotates the refresh token. A token that was already rotated means it was copied: the whole sign-in is revoked.
     * The exception is the first minute: a page reloaded (or a connection lost) before the new cookie arrived, or two
     * tabs refreshing together, send the old token again, and that must not sign the person out.
     */
    async refresh(token: string, role: Role, userAgent?: string) {
      const row = await db.query.refreshTokens.findFirst({ where: eq(refreshTokens.tokenHash, hashToken(token)) });
      if (!row || row.revokedAt || row.expiresAt <= new Date()) throw unauthorized();
      const again = !!row.rotatedAt && Date.now() - row.rotatedAt.getTime() < REFRESH_GRACE_MS;
      if (row.rotatedAt && !again) {
        await db.update(refreshTokens).set({ revokedAt: new Date() }).where(and(eq(refreshTokens.familyId, row.familyId), isNull(refreshTokens.revokedAt)));
        log.warn({ userId: row.userId, familyId: row.familyId }, "Refresh token reuse detected; session family revoked");
        throw unauthorized();
      }
      const user = await db.query.users.findFirst({ where: eq(users.id, row.userId) });
      // A cookie only refreshes the role it was issued for (checked before rotating, so a mix-up doesn't end the session).
      if (!user || user.status === "suspended" || user.role !== role) throw unauthorized();
      // The first use sets the time; a repeat within the minute keeps it, so the minute can't be stretched.
      await db.update(refreshTokens).set({ rotatedAt: new Date() }).where(and(eq(refreshTokens.id, row.id), isNull(refreshTokens.rotatedAt)));
      return issueSession(user, userAgent, row.familyId, user.role === "admin" ? row.expiresAt : undefined, row.proved);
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

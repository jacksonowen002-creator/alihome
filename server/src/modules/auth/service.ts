import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import type { Deps } from "../../deps.js";
import { otpCodes, refreshTokens, users } from "../../db/schema.js";
import { keyedHash, opaqueToken, otpCode, sameHash } from "../../lib/crypto.js";
import { badRequest, HttpError, tooMany, unauthorized } from "../../lib/errors.js";
import { maskPhone } from "../../lib/phone.js";
import type { Role } from "./tokens.js";

const OTP_TTL_MS = 10 * 60_000;
const OTP_MAX_ATTEMPTS = 5;
/** One code per minute and five per hour for a phone; a daily cap across all phones limits SMS-pumping costs. */
const PER_MINUTE = 1;
const PER_HOUR = 5;
const DAILY_CAP = 5_000;

export type PublicUser = { id: string; role: Role; name: string; phone: string; email: string | null; avatarUrl: string | null };
const toPublic = (u: typeof users.$inferSelect): PublicUser => ({ id: u.id, role: u.role, name: u.name, phone: u.phone, email: u.email, avatarUrl: u.avatarUrl });

export function createAuthService(deps: Deps) {
  const { db, kv, config, sms, tokens, log } = deps;
  const hashCode = (phone: string, role: Role, code: string) => keyedHash(config.HASH_PEPPER, "otp", phone, role, code);
  const hashToken = (token: string) => keyedHash(config.HASH_PEPPER, "refresh", token);

  async function throttle(phone: string, role: Role) {
    const base = `otp:${role}:${phone}`;
    if ((await kv.incr(`${base}:m`, 60)) > PER_MINUTE) throw tooMany("Please wait a minute before asking for another code.", 60);
    if ((await kv.incr(`${base}:h`, 3600)) > PER_HOUR) throw tooMany("Too many codes for this number. Try again in an hour.", 3600);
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
     * Sends a code. Always looks the same to the caller whether or not an account exists, so phone
     * numbers can't be enumerated. Providers get a code only if their account exists (they apply first).
     */
    async requestOtp(phone: string, role: Exclude<Role, "admin">) {
      await throttle(phone, role);
      if (role === "provider") {
        const existing = await db.query.users.findFirst({ where: and(eq(users.phone, phone), eq(users.role, "provider")) });
        if (!existing) {
          log.info({ phone: maskPhone(phone) }, "OTP requested for unknown provider");
          return;
        }
      }
      // Staging demo numbers use the fixed DEMO_CODE (config refuses this outside staging and development).
      const demo = config.demoPhones.has(phone) && config.DEMO_CODE;
      const code = demo || otpCode();
      await db.transaction(async (tx) => {
        // Only the newest code works.
        await tx.update(otpCodes).set({ consumedAt: new Date() }).where(and(eq(otpCodes.phone, phone), eq(otpCodes.role, role), isNull(otpCodes.consumedAt)));
        await tx.insert(otpCodes).values({ phone, role, codeHash: hashCode(phone, role, code), expiresAt: new Date(Date.now() + OTP_TTL_MS) });
      });
      if (demo) log.info({ phone: maskPhone(phone) }, "Demo number: fixed code, no SMS");
      else await sms.sendOtp(phone, code);
    },

    async verifyOtp(input: { phone: string; role: Exclude<Role, "admin">; code: string; name?: string }, userAgent?: string) {
      const { phone, role, code } = input;
      const invalid = () => badRequest("That code is wrong or has expired. Ask for a new one.");
      const row = await db.query.otpCodes.findFirst({
        where: and(eq(otpCodes.phone, phone), eq(otpCodes.role, role), isNull(otpCodes.consumedAt), gt(otpCodes.expiresAt, new Date())),
        orderBy: desc(otpCodes.createdAt),
      });
      if (!row) throw invalid();
      // Count the attempt atomically before comparing, so parallel guesses can't exceed the limit.
      const counted = await db
        .update(otpCodes)
        .set({ attempts: sql`${otpCodes.attempts} + 1` })
        .where(and(eq(otpCodes.id, row.id), isNull(otpCodes.consumedAt), lt(otpCodes.attempts, OTP_MAX_ATTEMPTS)))
        .returning({ attempts: otpCodes.attempts });
      if (!counted.length) throw invalid();
      if (!sameHash(row.codeHash, hashCode(phone, role, code))) throw invalid();
      let user = await db.query.users.findFirst({ where: and(eq(users.phone, phone), eq(users.role, role)) });
      // Ask for a name before using up the code, so a new customer can retry with it.
      if (!user && !input.name) throw new HttpError(400, "name_required", "Tell us your name to create your account.");
      // Consume atomically: two parallel requests with the same code can't both sign in.
      const used = await db.update(otpCodes).set({ consumedAt: new Date() }).where(and(eq(otpCodes.id, row.id), isNull(otpCodes.consumedAt))).returning({ id: otpCodes.id });
      if (!used.length) throw invalid();
      if (!user) {
        if (role !== "customer") throw invalid();
        [user] = await db.insert(users).values({ role, phone, name: input.name! }).onConflictDoNothing().returning();
        user ??= await db.query.users.findFirst({ where: and(eq(users.phone, phone), eq(users.role, role)) });
      }
      if (!user) throw invalid();
      if (user.status === "suspended") throw new HttpError(403, "suspended", "This account is suspended. Contact Alihome support.");
      return issueSession(user, userAgent);
    },

    /** Rotates the refresh token. A token that was already rotated means it was copied: the whole sign-in is revoked. */
    async refresh(token: string, userAgent?: string) {
      const row = await db.query.refreshTokens.findFirst({ where: eq(refreshTokens.tokenHash, hashToken(token)) });
      if (!row || row.revokedAt || row.expiresAt <= new Date()) throw unauthorized();
      if (row.rotatedAt) {
        await db.update(refreshTokens).set({ revokedAt: new Date() }).where(and(eq(refreshTokens.familyId, row.familyId), isNull(refreshTokens.revokedAt)));
        log.warn({ userId: row.userId, familyId: row.familyId }, "Refresh token reuse detected; session family revoked");
        throw unauthorized();
      }
      const claimed = await db.update(refreshTokens).set({ rotatedAt: new Date() }).where(and(eq(refreshTokens.id, row.id), isNull(refreshTokens.rotatedAt))).returning({ id: refreshTokens.id });
      if (!claimed.length) throw unauthorized();
      const user = await db.query.users.findFirst({ where: eq(users.id, row.userId) });
      if (!user || user.status === "suspended") throw unauthorized();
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

import { jwtVerify, SignJWT } from "jose";
import type { Config } from "../../config.js";
import { unauthorized } from "../../lib/errors.js";

export type Role = "customer" | "provider" | "admin";
export type AuthUser = { id: string; role: Role; exp: number };

const ISSUER = "alihome-api";
const AUDIENCE = "alihome";

/** Short-lived access tokens (JWT, HS256). Sent as `Authorization: Bearer …` and in the socket handshake. */
export function createTokenService(config: Config) {
  const key = new TextEncoder().encode(config.JWT_SECRET);
  return {
    async sign(user: { id: string; role: Role }) {
      const now = Math.floor(Date.now() / 1000);
      const exp = now + config.ACCESS_TOKEN_TTL_SECONDS;
      const token = await new SignJWT({ role: user.role })
        .setProtectedHeader({ alg: "HS256", typ: "JWT" })
        .setSubject(user.id)
        .setIssuer(ISSUER)
        .setAudience(AUDIENCE)
        .setIssuedAt(now)
        .setExpirationTime(exp)
        .sign(key);
      return { token, expiresAt: new Date(exp * 1000).toISOString() };
    },
    async verify(token: string): Promise<AuthUser> {
      try {
        // The algorithm is pinned: a token signed any other way (or "none") is rejected.
        const { payload } = await jwtVerify(token, key, { issuer: ISSUER, audience: AUDIENCE, algorithms: ["HS256"] });
        const role = payload.role;
        if (typeof payload.sub !== "string" || (role !== "customer" && role !== "provider" && role !== "admin") || typeof payload.exp !== "number") throw new Error("claims");
        return { id: payload.sub, role, exp: payload.exp };
      } catch {
        throw unauthorized();
      }
    },
  };
}
export type TokenService = ReturnType<typeof createTokenService>;

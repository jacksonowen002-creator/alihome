import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/** HMAC-SHA256 with the server pepper, as hex. Used for OTP codes and refresh tokens. */
export const keyedHash = (pepper: string, ...parts: string[]) => createHmac("sha256", pepper).update(parts.join("\u0000")).digest("hex");

export const sameHash = (a: string, b: string) => {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Uniformly random 6-digit code. */
export const otpCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

/** 256-bit opaque token, URL safe. */
export const opaqueToken = () => randomBytes(32).toString("base64url");

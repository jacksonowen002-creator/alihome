import { ApiError, LIVE, type Target } from "./client";
import type { Role } from "./client";

/**
 * Remembers that a sign-in code was sent, for the 10 minutes it works. People leave the page to read the email, and
 * phones often reload it when they come back: without this they would land on the first step with nowhere to type it.
 */
const TTL_MS = 10 * 60_000;
const key = (role: Role) => `alihome:code:${role}`;

export function rememberCodeSent(role: Role, target: Target) {
  if (!LIVE) return;
  try {
    localStorage.setItem(key(role), JSON.stringify({ target, at: Date.now() }));
  } catch {}
}

export function forgetCodeSent(role: Role) {
  try {
    localStorage.removeItem(key(role));
  } catch {}
}

export function codeSentTo(role: Role): { phone?: string; email?: string } | null {
  if (!LIVE) return null;
  try {
    const x = JSON.parse(localStorage.getItem(key(role)) ?? "null") as { target?: { phone?: string; email?: string }; at?: number } | null;
    if (x?.target && Date.now() - (x.at ?? 0) < TTL_MS) return x.target;
  } catch {}
  forgetCodeSent(role);
  return null;
}

/** Asked again too soon: an earlier code may already be in the inbox, so the code box must still open. */
export const tooSoon = (e: unknown): e is ApiError => e instanceof ApiError && e.status === 429;
export const haveCodeHint = (e: ApiError) => `${e.message} If you already have a code, enter it here.`;

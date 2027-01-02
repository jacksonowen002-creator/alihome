"use client";

/**
 * Talks to the Alihome API. The site calls its own origin (`/v1/...`); next.config.ts forwards those
 * requests to the API server, so the browser never needs the API's address and the refresh cookie
 * stays first-party. Access tokens live in memory only; the httpOnly refresh cookie brings them back
 * after a reload. Customer and provider sessions are separate, so both apps can be open in one browser.
 */

import { LIVE } from "@/lib/mode";
import { signedUp } from "@/lib/pixels";

export { LIVE };

export type Role = "customer" | "provider" | "admin";
export type ApiUser = { id: string; role: Role; name: string; phone: string | null; email: string | null; avatarUrl: string | null; prefs?: { email: boolean; offers: boolean }; available?: boolean; days?: boolean[]; since?: string };

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

type Session = { token: string; expiresAt: number; user: ApiUser; canSwitch: boolean };
type SessionBody = { accessToken: string; accessTokenExpiresAt: string; user: ApiUser; canSwitch?: boolean };
const sessions: Partial<Record<Role, Session>> = {};
const refreshing: Partial<Record<Role, Promise<Session | null>>> = {};
const listeners = new Set<(role: Role, user: ApiUser | null) => void>();

/** Called when a session starts or ends (sign-in, refresh failure, sign-out). */
export function onSession(fn: (role: Role, user: ApiUser | null) => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
const emit = (role: Role, user: ApiUser | null) => listeners.forEach((fn) => fn(role, user));

export const sessionUser = (role: Role) => sessions[role]?.user ?? null;
/** After a profile change: the next sync shows the saved account. */
export function setSessionUser(role: Role, user: ApiUser) {
  const s = sessions[role];
  if (s) s.user = user;
}
/** The server already ended the session (signed out everywhere, account deleted). */
export function dropSession(role: Role) {
  delete sessions[role];
  emit(role, null);
}

function keep(role: Role, body: SessionBody) {
  sessions[role] = { token: body.accessToken, expiresAt: new Date(body.accessTokenExpiresAt).getTime(), user: body.user, canSwitch: body.canSwitch === true };
  return sessions[role]!;
}

async function raw(method: string, path: string, body?: unknown, token?: string) {
  let res: Response;
  const photo = body instanceof Blob;
  try {
    res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: {
        "x-requested-with": "alihome",
        ...(body !== undefined ? { "content-type": photo ? body.type : "application/json" } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: photo ? body : body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "offline", "Can't reach Alihome. Check your connection and try again.");
  }
  let text: string;
  try {
    // A file (an ID document) rather than JSON.
    if (res.ok && /^(image\/|application\/pdf)/.test(res.headers.get("content-type") ?? "")) return await res.blob();
    text = await res.text();
  } catch {
    // The connection dropped halfway through the answer.
    throw new ApiError(0, "offline", "Can't reach Alihome. Check your connection and try again.");
  }
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const e = (data as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
    // Validation errors list the fields: [{ field, message }]. The first one is the most useful message to show.
    const fields: Record<string, string> = {};
    if (Array.isArray(e?.details)) for (const d of e.details as { field?: string; message?: string }[]) if (d?.message) fields[d.field || "_"] ??= d.message;
    const first = Object.values(fields)[0];
    const message = first ?? e?.message ?? (res.status >= 500 ? "Something went wrong. Please try again." : "That didn't work. Please try again.");
    throw new ApiError(res.status, e?.code ?? "error", message, fields);
  }
  return data;
}

/** Gets a fresh access token from the refresh cookie. Resolves null when there is no session. */
export function refresh(role: Role): Promise<Session | null> {
  refreshing[role] ??= (async () => {
    try {
      const body = (await raw("POST", `/v1/auth/refresh?role=${role}`)) as SessionBody;
      const s = keep(role, body);
      emit(role, s.user);
      return s;
    } catch (e) {
      // Only a refused session signs the app out. Busy (429), server trouble (5xx) or offline keeps it for the next try.
      if (e instanceof ApiError && [400, 401, 403].includes(e.status)) {
        delete sessions[role];
        emit(role, null);
        return null;
      }
      throw e;
    } finally {
      delete refreshing[role];
    }
  })();
  return refreshing[role]!;
}

let acted = 0;
/** The person just changed a booking, payment or complaint in this tab: its own notification needs no banner on top. */
export const justActed = () => Date.now() - acted < 4000;

/** Calls the API as the given role, refreshing the access token when it is about to expire or was rejected. */
export async function api<T = unknown>(role: Role | null, method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  if (!role) return (await raw(method, path, body)) as T;
  if (method !== "GET" && /^\/v1\/(bookings|payments|complaints|provider\/withdrawals)/.test(path)) acted = Date.now();
  let s = sessions[role];
  if (!s || s.expiresAt - Date.now() < 30_000) s = (await refresh(role)) ?? undefined;
  if (!s) throw new ApiError(401, "unauthorized", "Please sign in again.");
  try {
    return (await raw(method, path, body, s.token)) as T;
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401) throw e;
    const again = await refresh(role);
    if (!again) throw e;
    return (await raw(method, path, body, again.token)) as T;
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
function toBlob(dataUrl: string) {
  const [head = "", data = ""] = dataUrl.split(",");
  return new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: /data:([^;]+)/.exec(head)?.[1] ?? "image/jpeg" });
}

/**
 * Uploads picked photos (data URLs) and returns their links; links that are already uploaded pass through. One at a
 * time, and a busy server is asked again, so a slow connection doesn't lose a photo.
 */
export async function uploadPhotos(role: Role, photos: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const p of photos) {
    if (!p.startsWith("data:")) {
      out.push(p);
      continue;
    }
    for (let i = 0; ; i++) {
      try {
        out.push((await api<{ url: string }>(role, "POST", "/v1/uploads", toBlob(p))).url);
        break;
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 503) || i >= 4) throw e;
        await wait(400 * (i + 1));
      }
    }
  }
  return out;
}

/** The current access token (for the realtime connection). */
export async function accessToken(role: Role) {
  let s = sessions[role];
  if (!s || s.expiresAt - Date.now() < 30_000) s = (await refresh(role)) ?? undefined;
  return s?.token ?? null;
}

export type Target = { phone: string } | { email: string };

export async function requestCode(target: Target, role: Role) {
  await raw("POST", "/v1/auth/otp/request", { ...target, role });
}

/**
 * Checks the code and signs in. `account` is for the main log in, which people with either kind of account use:
 * "any" opens the provider account when the phone or email only has that one, and fails with `choose_account` when it
 * has both (ask, then call again with "provider" or "customer" and the same code). The returned `role` says which
 * account was opened; its session is kept under that role.
 */
export async function verifyCode(target: Target, role: Role, code: string, name?: string, account?: "any" | "customer" | "provider") {
  const body = (await raw("POST", "/v1/auth/otp/verify", { ...target, role, code, ...(name ? { name } : {}), ...(account ? { account } : {}) })) as SessionBody & { created?: boolean };
  if (body.created) signedUp();
  const opened = account ? body.user.role : role;
  const s = keep(opened, body);
  emit(opened, s.user);
  return s.user;
}

/**
 * Whether this session can move to the person's other account (customer to provider, or back) without logging in
 * again. The server decides: it needs an account of the other kind on the phone or email the code was sent to (a
 * provider gets a customer account made on the way).
 */
export const canSwitch = (role: Role) => sessions[role]?.canSwitch ?? false;

/**
 * Moves from one account to the person's other one. The server ends the session it came from and starts the other;
 * the caller then updates the screens (see `useSwitchAccount`), which also tells listeners the old session is over.
 */
export async function switchAccount(from: "customer" | "provider") {
  // While the session still works: this device stops getting the old account's push notifications.
  await import("@/lib/push").then((m) => m.dropPush(from)).catch(() => undefined);
  const body = (await raw("POST", `/v1/auth/switch?role=${from}`)) as SessionBody;
  delete sessions[from];
  const s = keep(body.user.role, body);
  emit(body.user.role, s.user);
  return s.user;
}

export async function signOut(role: Role) {
  // While the session still works: this device stops getting the person's push notifications.
  await import("@/lib/push").then((m) => m.dropPush(role)).catch(() => undefined);
  try {
    await raw("POST", `/v1/auth/logout?role=${role}`);
  } finally {
    delete sessions[role];
    emit(role, null);
  }
}

"use client";

/**
 * Push notifications on this device: they arrive while Alihome is closed. Permission is asked only when the person
 * taps the switch. The subscription belongs to whoever is signed in and is removed when they sign out.
 */
import { useCallback, useEffect, useState } from "react";
import { LIVE, api, sessionUser, type Role } from "@/lib/api/client";

/** unsupported: this browser can't. install: iPhone, works once Alihome is on the Home Screen. off: not switched on by the server. */
export type PushState = "loading" | "unsupported" | "install" | "unavailable" | "blocked" | "off" | "on";

const OWNER = "alihome:push";
let key: Promise<string | null> | null = null;
const serverKey = () =>
  (key ??= api<{ key: string | null }>(null, "GET", "/v1/push/key").then(
    (r) => r.key,
    () => {
      key = null;
      return null;
    },
  ));

const bytes = (b64url: string) => Uint8Array.from(atob(b64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const iosBrowser = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && !window.matchMedia("(display-mode: standalone)").matches;
const registration = async () => (await navigator.serviceWorker.getRegistration()) ?? null;
const owner = () => localStorage.getItem(OWNER);

async function current(role: Role): Promise<PushState> {
  if (!LIVE) return "unavailable";
  if (!supported()) return iosBrowser() ? "install" : "unsupported";
  if (!(await serverKey())) return "unavailable";
  if (Notification.permission === "denied") return "blocked";
  const sub = await (await registration())?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" && owner() === role ? "on" : "off";
}

async function save(role: Role, reg: ServiceWorkerRegistration) {
  const k = await serverKey();
  if (!k) return false;
  let sub = await reg.pushManager.getSubscription();
  // Made with an older server key: it would never receive anything.
  const was = sub?.options.applicationServerKey;
  if (sub && was && btoa(String.fromCharCode(...new Uint8Array(was))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") !== k) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(k) });
  const { endpoint, keys } = sub.toJSON();
  await api(role, "POST", "/v1/push/subscriptions", { endpoint, keys });
  localStorage.setItem(OWNER, role);
  return true;
}

/** Before signing out: this device stops getting the person's notifications. Never blocks the sign-out for long. */
export async function dropPush(role: Role) {
  try {
    if (!LIVE || !supported() || owner() !== role) return;
    localStorage.removeItem(OWNER);
    sessionStorage.removeItem(OWNER);
    const sub = await (await registration())?.pushManager.getSubscription();
    if (!sub) return;
    await Promise.race([api(role, "POST", "/v1/push/unsubscribe", { endpoint: sub.endpoint }).catch(() => undefined), new Promise((r) => setTimeout(r, 2500))]);
    await sub.unsubscribe();
  } catch {
    /* signing out matters more */
  }
}

/**
 * Once per visit and person: tells the server about the subscription in use. Browsers renew them now and then, and
 * after a session ran out someone else may have signed in here.
 */
export async function keepPush(role: Role) {
  const user = sessionUser(role);
  if (!user || sessionStorage.getItem(OWNER) === user.id || (await current(role)) !== "on") return;
  const reg = await registration();
  if (reg && (await save(role, reg))) sessionStorage.setItem(OWNER, user.id);
}

export function usePush(role: Role, signedIn: boolean) {
  const [state, setState] = useState<PushState>("loading");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    void current(role).then(
      (s) => alive && setState(s),
      () => alive && setState("unsupported"),
    );
    return () => void (alive = false);
  }, [role, signedIn]);

  /** Returns what went wrong, or null. Must run from a tap: browsers ignore permission requests otherwise. */
  const turn = useCallback(
    async (on: boolean): Promise<string | null> => {
      setBusy(true);
      try {
        if (!on) {
          await dropPush(role);
          return null;
        }
        if ((await Notification.requestPermission()) !== "granted") return Notification.permission === "denied" ? "Notifications are blocked for Alihome in this browser's settings." : "Notifications stay off.";
        const reg = (await registration()) ?? (await navigator.serviceWorker.register("/sw.js"));
        await navigator.serviceWorker.ready;
        return (await save(role, reg)) ? null : "Push isn't available right now. Try again later.";
      } catch {
        return "This browser couldn't switch push on. Check your connection and try again.";
      } finally {
        setState(await current(role).catch(() => "unsupported" as const));
        setBusy(false);
      }
    },
    [role],
  );
  return { state, busy, turn };
}

"use client";

/**
 * The notification chime: two soft notes made in the browser (no file to download). Browsers allow sound only after
 * the person has tapped or typed on the page, so the first tap wakes it up. On or off is saved per device.
 */
const KEY = "alihome:sound";
const LAST = "alihome:chimed";
let ctx: AudioContext | null = null;

export const soundOn = () => {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return false;
  }
};
export function setSound(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* private window: the choice lasts until the page closes */
  }
}

function wake() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  } catch {
    ctx = null;
  }
}

/** Call once: the first tap or key press allows the chime. Returns the clean-up. */
export function armSound() {
  const go = () => {
    wake();
    if (ctx?.state === "running") off();
  };
  const off = () => ["pointerdown", "keydown"].forEach((e) => window.removeEventListener(e, go));
  ["pointerdown", "keydown"].forEach((e) => window.addEventListener(e, go, { passive: true }));
  return off;
}

/** Plays the chime for a notification, once even when Alihome is open in several tabs. */
export function chime(id: string, force = false) {
  if (!force) {
    if (!soundOn()) return;
    try {
      if (localStorage.getItem(LAST) === id) return;
      localStorage.setItem(LAST, id);
    } catch {
      /* no storage: play */
    }
  } else wake();
  if (!ctx) return;
  // A sound that can't start now must not start later, on some unrelated tap.
  if (ctx.state !== "running" && !force) return;
  const t = ctx.currentTime + 0.02;
  for (const [i, hz] of [880, 1174.66].entries()) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const at = t + i * 0.13;
    o.type = "sine";
    o.frequency.value = hz;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.16, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.42);
    o.connect(g).connect(ctx.destination);
    o.start(at);
    o.stop(at + 0.45);
  }
}

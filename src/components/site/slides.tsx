"use client";

import { useEffect, useRef, useState } from "react";

/** True when the person asked their device for less motion: banners then stay still until they press play. */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    const read = () => setReduced(m.matches);
    read();
    m.addEventListener("change", read);
    return () => m.removeEventListener("change", read);
  }, []);
  return reduced;
}

/** Calls `next` every `ms` while `running`, skipping the turns when the tab is in the background. */
export function useAutoAdvance(running: boolean, ms: number, next: () => void) {
  const fn = useRef(next);
  useEffect(() => {
    fn.current = next;
  });
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") fn.current();
    }, ms);
    return () => clearInterval(t);
  }, [running, ms]);
}

/** Stops and starts a banner that moves by itself: anything that moves for more than a few seconds needs this. */
export function SlidePause({ stopped, onToggle }: { stopped: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="spause" aria-label={stopped ? "Play the banner slides" : "Pause the banner slides"} onClick={onToggle}>
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" fill="currentColor">
        {stopped ? <path d="M2 1l7 4-7 4z" /> : <path d="M1.5 1h2.5v8H1.5zM6 1h2.5v8H6z" />}
      </svg>
    </button>
  );
}

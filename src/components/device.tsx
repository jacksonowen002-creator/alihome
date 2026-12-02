"use client";

import { createContext, useContext, useEffect, useState } from "react";

/**
 * Picks the mobile (390 PWA frames) or desktop (1440 frames) design for a route.
 * The server guesses from the user agent so phones get mobile HTML on first paint (and the
 * smartphone crawler indexes the mobile page); the client then follows the real viewport width.
 */

export const MOBILE_QUERY = "(max-width: 899px)";
const DeviceCtx = createContext(false);

export function DeviceProvider({ initialMobile, children }: { initialMobile: boolean; children: React.ReactNode }) {
  const [mobile, setMobile] = useState(initialMobile);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    const apply = () => {
      setMobile(mq.matches);
      // Desktop frames are 1440 wide: scale them down on smaller desktop windows.
      const z = mq.matches ? 1 : Math.min(1, window.innerWidth / 1440);
      document.documentElement.style.setProperty("--dz", String(z));
    };
    apply();
    mq.addEventListener("change", apply);
    window.addEventListener("resize", apply);
    return () => {
      mq.removeEventListener("change", apply);
      window.removeEventListener("resize", apply);
    };
  }, []);

  return <DeviceCtx.Provider value={mobile}>{children}</DeviceCtx.Provider>;
}

export const useIsMobile = () => useContext(DeviceCtx);

export function Adaptive({ mobile, desktop }: { mobile: React.ReactNode; desktop: React.ReactNode }) {
  return <>{useIsMobile() ? mobile : desktop}</>;
}

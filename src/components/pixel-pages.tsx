"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { pageView } from "@/lib/pixels";

/** Tells the ad pixels about each page a visitor opens (src/lib/pixels.ts). */
export function PixelPages() {
  const path = usePathname();
  const last = useRef("");
  useEffect(() => {
    if (last.current === path) return;
    last.current = path;
    pageView(path);
  }, [path]);
  return null;
}

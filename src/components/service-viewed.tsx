"use client";

import { useEffect } from "react";
import { viewedService } from "@/lib/pixels";

/** Tells the ad pixels that a visitor opened this service (src/lib/pixels.ts). */
export function ServiceViewed({ slug, title }: { slug: string; title: string }) {
  useEffect(() => {
    // After the page visit itself, which is sent first.
    const t = setTimeout(() => viewedService({ slug, title }), 0);
    return () => clearTimeout(t);
  }, [slug, title]);
  return null;
}

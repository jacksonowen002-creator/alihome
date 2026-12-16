"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useIsMobile } from "@/components/device";
import { LIVE } from "@/lib/mode";
import { useStore } from "@/lib/store";

/**
 * On the public home page: people who are signed in go to their own dashboard. On a phone the home page already is the
 * customer's start screen, so only providers move on.
 */
export function GoToDashboard() {
  const { state } = useStore();
  const mobile = useIsMobile();
  const router = useRouter();
  const to = !LIVE || !state.hydrated ? null : state.providerSignedIn ? "/provider" : state.signedIn && !mobile ? "/bookings" : null;
  useEffect(() => {
    if (to) router.replace(to);
  }, [to, router]);
  return null;
}

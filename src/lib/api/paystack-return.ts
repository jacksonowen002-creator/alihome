"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { syncLive, useActions } from "@/lib/store";
import { ApiError, LIVE, api } from "./client";

/**
 * Paystack sends the customer back to /checkout?reference=AH-PY-…. The API checks the payment with
 * Paystack (the same check as the webhook, whichever comes first), then the page shows the booking.
 */
export function usePaystackReturn() {
  const params = useSearchParams();
  const router = useRouter();
  const { toast } = useActions();
  const reference = params.get("reference");
  const done = useRef<string | null>(null);
  useEffect(() => {
    if (!LIVE || !reference || done.current === reference) return;
    done.current = reference;
    api<{ booking: { id: string; status: string } }>("customer", "GET", `/v1/payments/verify/${encodeURIComponent(reference)}`)
      .then(({ booking }) => {
        toast(booking.status === "scheduled" ? "Payment received. Your job is booked." : "We're confirming your payment with Paystack.");
        syncLive();
        router.replace(`/checkout?booking=${booking.id}`);
      })
      .catch((e) => toast(e instanceof ApiError ? e.message : "We couldn't check the payment. Refresh in a moment."));
  }, [reference, router, toast]);
  return Boolean(LIVE && reference);
}

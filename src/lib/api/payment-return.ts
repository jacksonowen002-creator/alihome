"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { syncLive, useActions } from "@/lib/store";
import { booked } from "@/lib/pixels";
import { ApiError, LIVE, api } from "./client";

/**
 * The payment provider sends the customer back to /checkout with our reference in the link: Paystack as
 * ?reference=AH-PY-…, Flutterwave as ?status=…&tx_ref=AH-PY-…&transaction_id=…. The API checks the payment
 * with the provider (the same check as the webhook, whichever comes first), then the page shows the booking.
 */
export function usePaymentReturn() {
  const params = useSearchParams();
  const router = useRouter();
  const { toast } = useActions();
  const reference = params.get("reference") ?? params.get("tx_ref");
  const tx = params.get("transaction_id");
  const cancelled = params.get("status") === "cancelled";
  const done = useRef<string | null>(null);
  useEffect(() => {
    if (!LIVE || !reference || done.current === reference) return;
    done.current = reference;
    // Flutterwave's own id for the charge is only a hint: the API checks that it belongs to this payment.
    const hint = tx && /^\d{1,20}$/.test(tx) ? `?tx=${tx}` : "";
    api<{ booking: { id: string; status: string; payment?: { amount: number } } }>("customer", "GET", `/v1/payments/verify/${encodeURIComponent(reference)}${hint}`)
      .then(({ booking }) => {
        if (booking.status === "scheduled" && booking.payment) booked(reference, booking.payment.amount);
        toast(
          booking.status === "scheduled"
            ? "Payment received. Your job is booked."
            : cancelled
              ? "Payment cancelled. You can pay again when you're ready."
              : "Not confirmed yet. If you paid, it shows here in a few minutes. If not, you can pay again.",
        );
        syncLive();
        router.replace(`/checkout?booking=${booking.id}`);
      })
      .catch((e) => {
        // Never leave the page waiting: the webhook confirms the payment even when this check fails.
        toast(e instanceof ApiError ? e.message : "We couldn't check the payment. Refresh in a moment.");
        router.replace("/bookings");
      });
  }, [reference, tx, cancelled, router, toast]);
  return Boolean(LIVE && reference);
}

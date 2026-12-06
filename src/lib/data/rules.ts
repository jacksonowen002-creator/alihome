import type { BookingStatus } from "./types";

/**
 * Booking state machine. The store enforces these rules on the client; the backend must enforce
 * the same rules server-side (never trust the client for status changes or amounts).
 *
 *   requested ──quote──▶ quoted ──accept──▶ awaiting_payment ──pay (held)──▶ scheduled ──start──▶ in_progress
 *
 *   in_progress ──customer confirms──▶ completed (10% commission kept, 90% released to the provider)
 *   in_progress ──marked done, 3 days without a confirmation or dispute──▶ completed (released automatically)
 *   in_progress ──customer disputes──▶ disputed ──decision──▶ completed   (release, or partial refund)
 *                                                          ├▶ cancelled   (full refund)
 *                                                          └▶ in_progress (provider returns to fix; money stays held)
 *   requested / quoted can be declined. Everything before in_progress can be cancelled; held money is refunded in full.
 *   Marking a job done is a flag (providerDoneAt), not a status.
 */
export const TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  requested: ["quoted", "declined", "cancelled"],
  quoted: ["awaiting_payment", "declined", "cancelled"],
  awaiting_payment: ["scheduled", "cancelled"],
  scheduled: ["in_progress", "cancelled"],
  in_progress: ["completed", "disputed"],
  disputed: ["completed", "cancelled", "in_progress"],
  completed: [],
  cancelled: [],
  declined: [],
};

export const canMove = (from: BookingStatus, to: BookingStatus) => TRANSITIONS[from].includes(to);

/** Who may trigger each transition (backend authorisation). */
export const ACTOR: Partial<Record<BookingStatus, "customer" | "provider" | "system">> = {
  quoted: "provider", // send official quotation
  awaiting_payment: "customer", // accept quotation
  scheduled: "system", // Paystack webhook verified, money held
  in_progress: "provider", // start job
  disputed: "customer", // only while the payment is held
  completed: "customer", // confirm completion; or an admin decision
  cancelled: "customer",
  declined: "provider", // or customer declining a quotation
};

/** Platform commission. Deducted server-side when the held money is released; shown to providers before quoting. */
export const COMMISSION_RATE = 0.1;
/** Held money is released this many days after the provider marks the job done, unless the customer confirms or disputes first. */
export const AUTO_RELEASE_DAYS = 3;
export const MIN_QUOTE = 1000;
export const MIN_WITHDRAWAL = 5000;
export const QUOTE_VALIDITY_HOURS = [24, 48, 168] as const;

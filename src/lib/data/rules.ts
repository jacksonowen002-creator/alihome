import type { BookingStatus } from "./types";

/**
 * Booking state machine. The store enforces these rules on the client; the backend must enforce
 * the same rules server-side (never trust the client for status changes or amounts).
 *
 *   requested ──quote──▶ quoted ──accept──▶ scheduled ──start──▶ in_progress
 *       │                  │                   │                     │ (provider marks done: flag only)
 *       │                  └──decline──▶ declined                    └──confirm──▶ awaiting_payment ──pay──▶ completed
 *       └──decline (provider) / cancel (customer) ──▶ declined / cancelled
 */
export const TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  requested: ["quoted", "declined", "cancelled"],
  quoted: ["scheduled", "declined", "cancelled"],
  scheduled: ["in_progress", "cancelled"],
  in_progress: ["awaiting_payment"],
  awaiting_payment: ["completed"],
  completed: [],
  cancelled: [],
  declined: [],
};

export const canMove = (from: BookingStatus, to: BookingStatus) => TRANSITIONS[from].includes(to);

/** Who may trigger each transition (backend authorisation). */
export const ACTOR: Partial<Record<BookingStatus, "customer" | "provider" | "system">> = {
  quoted: "provider", // send official quotation
  scheduled: "customer", // accept quotation
  in_progress: "provider", // start job
  awaiting_payment: "customer", // confirm completion
  completed: "system", // Paystack webhook verified
  cancelled: "customer",
  declined: "provider", // or customer declining a quotation
};

/** Platform commission. Computed server-side at payment time; shown to providers before quoting. */
export const COMMISSION_RATE = 0.1;
export const MIN_QUOTE = 1000;
export const MIN_WITHDRAWAL = 5000;
export const QUOTE_VALIDITY_HOURS = [24, 48, 168] as const;

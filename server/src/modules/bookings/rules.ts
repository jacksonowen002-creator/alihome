/**
 * Booking state machine, the same as the frontend's src/lib/data/rules.ts. The server is the source of
 * truth: every status change goes through `assertMove`, and an invalid one answers 409.
 *
 *   requested ──quote──▶ quoted ──accept──▶ awaiting_payment ──pay (held)──▶ scheduled ──start──▶ in_progress
 *   in_progress ──confirm / 3 days after done──▶ completed      in_progress ──dispute──▶ disputed
 *   disputed ──decision──▶ completed | cancelled | in_progress
 *   quoted ──revise──▶ quoted (a new price, or the old one expired). requested / quoted can be declined. Everything before in_progress can be cancelled.
 */
import { conflict } from "../../lib/errors.js";

export const BOOKING_STATUSES = ["requested", "quoted", "awaiting_payment", "scheduled", "in_progress", "disputed", "completed", "cancelled", "declined"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  requested: ["quoted", "declined", "cancelled"],
  quoted: ["quoted", "awaiting_payment", "declined", "cancelled"],
  awaiting_payment: ["scheduled", "cancelled"],
  scheduled: ["in_progress", "cancelled"],
  in_progress: ["completed", "disputed"],
  disputed: ["completed", "cancelled", "in_progress"],
  completed: [],
  cancelled: [],
  declined: [],
};

export const canMove = (from: BookingStatus, to: BookingStatus) => TRANSITIONS[from].includes(to);

export function assertMove(from: BookingStatus, to: BookingStatus) {
  if (!canMove(from, to)) throw conflict(`This booking is ${from.replace("_", " ")} and can't be moved to ${to.replace("_", " ")}.`);
}

/** Tabs in "My bookings" and the provider's jobs list. */
export const TABS = {
  active: ["requested", "quoted", "awaiting_payment", "scheduled", "in_progress", "disputed"],
  completed: ["completed"],
  cancelled: ["cancelled", "declined"],
} as const satisfies Record<string, readonly BookingStatus[]>;

export const COMMISSION_RATE = 0.1;
export const AUTO_RELEASE_DAYS = 3;
export const MIN_QUOTE = 1000;
/** Upper bound so a typo (an extra zero or three) can't become a real charge. */
export const MAX_QUOTE = 10_000_000;
export const QUOTE_VALIDITY_HOURS = [24, 48, 168] as const;
export const MAX_PHOTOS = 6;
/** Nobody answered: a request, an expired quotation or an unpaid booking closes by itself after this long. */
export const STALE_DAYS = 7;

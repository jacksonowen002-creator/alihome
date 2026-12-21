import { and, eq, inArray, not } from "drizzle-orm";
import { bookings, payments, users, walletEntries } from "../../db/schema.js";
import type { Exec } from "../chat/service.js";
import { COMMISSION_RATE } from "../bookings/rules.js";

/**
 * Money movements on a booking. Every function runs inside the caller's transaction, after the booking row
 * is locked, so a payment is settled once whatever races or retries happen (backed by unique indexes).
 */

export type PaymentDTO = {
  ref: string;
  amount: number;
  commission: number;
  method: "card" | "transfer" | "ussd";
  at: string;
  status: "held" | "released" | "refunded";
  refunded?: number;
  settledAt?: string;
};

export const commissionOn = (amount: number) => Math.round(amount * COMMISSION_RATE);

/** The payment that counts for each booking (paid, not a duplicate), in the frontend's Payment shape. */
export async function paymentsFor(exec: Exec, bookingIds: string[]) {
  const map = new Map<string, PaymentDTO>();
  if (!bookingIds.length) return map;
  const rows = await exec
    .select()
    .from(payments)
    .where(and(inArray(payments.bookingId, bookingIds), not(eq(payments.status, "initialized")), eq(payments.duplicate, false)));
  for (const p of rows) {
    map.set(p.bookingId, {
      ref: p.reference,
      amount: p.amount,
      // While held, the commission that will apply if nothing is refunded (what the frontend shows).
      commission: p.commission ?? commissionOn(p.amount),
      method: p.channel,
      at: (p.paidAt ?? p.createdAt).toISOString(),
      status: p.status as PaymentDTO["status"],
      ...(p.refunded ? { refunded: p.refunded } : {}),
      ...(p.settledAt ? { settledAt: p.settledAt.toISOString() } : {}),
    });
  }
  return map;
}

/** The held payment of a booking, locked. Call after locking the booking (lock order: booking, then payment). */
export async function heldPayment(tx: Exec, bookingId: string) {
  const [p] = await tx.select().from(payments).where(and(eq(payments.bookingId, bookingId), eq(payments.status, "held"), eq(payments.duplicate, false))).for("update");
  return p;
}

const short = (name: string) => `${name.split(" ")[0]} ${name.split(" ")[1]?.[0] ? `${name.split(" ")[1]![0]}.` : ""}`.trim();

/**
 * Ends the hold: `refund` naira go back to the customer (queued for the payment provider), Alihome keeps 10% of the rest
 * and the remainder is credited to the provider's wallet. Returns the timeline events to record.
 */
export async function settle(tx: Exec, b: typeof bookings.$inferSelect, p: typeof payments.$inferSelect, refund: number, now: Date) {
  if (refund < 0 || refund > p.amount || !Number.isInteger(refund)) throw new Error(`Invalid refund ${refund} for ${p.reference}`);
  const rest = p.amount - refund;
  const commission = commissionOn(rest);
  await tx
    .update(payments)
    .set({ status: rest > 0 ? "released" : "refunded", commission, refunded: refund || null, settledAt: now, ...(refund ? { refundState: "pending" } : {}) })
    .where(eq(payments.id, p.id));
  const events: { type: string; note?: string }[] = [];
  if (refund) events.push({ type: "refunded", note: `₦${refund.toLocaleString("en-NG")}` });
  if (rest > 0) {
    const [c] = await tx.select({ name: users.name }).from(users).where(eq(users.id, b.customerId));
    await tx.insert(walletEntries).values({
      providerId: b.providerId,
      kind: "earning",
      status: "credited",
      title: `${b.title} · ${short(c?.name ?? "Customer")}`.slice(0, 160),
      ref: b.ref,
      amount: rest - commission,
      gross: rest,
      commission,
      bookingId: b.id,
      createdAt: now,
    });
    events.push({ type: "released" });
  }
  return events;
}

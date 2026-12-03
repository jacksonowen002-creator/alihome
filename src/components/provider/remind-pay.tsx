"use client";

import type { Booking } from "@/lib/data/types";
import { customerOf } from "@/lib/data/view";
import { REMIND_EVERY_MS } from "@/lib/policy";
import { useActions, useStore } from "@/lib/store";

/** Finished but unpaid job: the provider asks the customer to pay in Alihome (never in cash). */
export function RemindPay({ b, large = false }: { b: Booking; large?: boolean }) {
  const db = useStore().state.db;
  const { remindPayment, toast } = useActions();
  if (b.status !== "awaiting_payment" && !(b.status === "in_progress" && b.providerDoneAt)) return null;
  const sent = Boolean(b.payRemindedAt && Date.now() - new Date(b.payRemindedAt).getTime() < REMIND_EVERY_MS);
  return (
    <button
      type="button"
      className={`btn ${large ? "l " : ""}${sent ? "dis" : large ? "p pbtn" : "o"}`}
      style={large ? undefined : { height: 38 }}
      disabled={sent}
      onClick={() => { remindPayment(b.id); toast(`${customerOf(db, b).name.split(" ")[0]} was asked to pay in Alihome`); }}
    >
      {sent ? "Reminder sent" : "Ask for payment"}
    </button>
  );
}

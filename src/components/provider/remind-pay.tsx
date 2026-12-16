"use client";

import type { Booking } from "@/lib/data/types";
import { customerOf } from "@/lib/data/view";
import { REMIND_EVERY_MS } from "@/lib/policy";
import { useActions, useStore } from "@/lib/store";

/** Provider reminder: pay (quotation accepted) or confirm the work (job marked done). */
export function RemindPay({ b, large = false }: { b: Booking; large?: boolean }) {
  const db = useStore().state.db;
  const { remindPayment, toast } = useActions();
  if (b.status !== "awaiting_payment" && !(b.status === "in_progress" && b.providerDoneAt)) return null;
  const due = b.status === "awaiting_payment";
  const sent = Boolean(b.payRemindedAt && Date.now() - new Date(b.payRemindedAt).getTime() < REMIND_EVERY_MS);
  return (
    <button
      type="button"
      className={`btn ${large ? "l " : ""}${sent ? "dis" : large ? "p pbtn" : "o"}`}
      style={large ? undefined : { height: 38 }}
      disabled={sent}
      onClick={async () => { if (await remindPayment(b.id)) toast(`${customerOf(db, b).name.split(" ")[0]} was asked to ${due ? "pay in Alihome" : "confirm the job"}`); }}
    >
      {sent ? "Reminder sent" : due ? "Ask for payment" : "Ask to confirm"}
    </button>
  );
}

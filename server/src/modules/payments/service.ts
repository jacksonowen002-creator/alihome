import { randomBytes } from "node:crypto";
import { and, desc, eq, gte, lt, not, or, sql } from "drizzle-orm";
import type { Deps } from "../../deps.js";
import { bankAccounts, bookings, payments, users, walletEntries } from "../../db/schema.js";
import { badRequest, conflict, HttpError, notFound, tooMany, unauthorized } from "../../lib/errors.js";
import type { AuthUser } from "../auth/tokens.js";
import type { BookingService } from "../bookings/service.js";
import type { NotificationService } from "../notifications/service.js";
import { commissionOn } from "./ledger.js";
import type { Gateway, GatewayError, WebhookHeaders } from "./gateway.js";

export const MIN_WITHDRAWAL = 5000;
const MAX_BANK_ACCOUNTS = 3;
/** Charge attempts per customer per hour: room for a declined card or two, not for card-testing scripts. */
const CHECKOUTS_PER_HOUR = 15;
/** After this many failed attempts a refund stops retrying and waits for the admin (logged as an error). */
const MAX_REFUND_ATTEMPTS = 8;
const STALE_CLAIM_MS = 5 * 60_000;

export type WalletTxDTO = {
  id: string;
  kind: "earning" | "withdrawal";
  title: string;
  ref: string;
  amount: number;
  gross?: number;
  commission?: number;
  at: string;
  status: "credited" | "pending" | "paid" | "rejected";
};

const mask = (n: string) => `•••• ${n.slice(-4)}`;
const bankDTO = (a: typeof bankAccounts.$inferSelect) => ({ id: a.id, name: `${a.bankName} ${mask(a.accountNumber)}`, bank: a.bankName, holder: a.holder });

export function createPaymentService(deps: Deps, gateway: Gateway, notes: NotificationService) {
  const { db, kv, cache, log } = deps;
  // Set after construction: bookings need the refund queue, and payments need bookings to mark them paid.
  let bookings_: BookingService | undefined;
  const bookingService = () => bookings_!;

  /** Sum of every wallet entry that isn't rejected: earnings minus withdrawals paid or still pending. */
  async function available(exec: Pick<Deps["db"], "select">, providerId: string) {
    const [r] = await exec
      .select({ n: sql<string>`coalesce(sum(${walletEntries.amount}), 0)` })
      .from(walletEntries)
      .where(and(eq(walletEntries.providerId, providerId), not(eq(walletEntries.status, "rejected"))));
    return Number(r?.n ?? 0);
  }

  return {
    attach(b: BookingService) {
      bookings_ = b;
    },

    /**
     * Opens the payment provider's checkout for an accepted quotation. The amount comes from the quotation on the
     * server, never from the client. The provider needs an email for the receipt; it is saved on the account the first time.
     */
    async initialize(user: AuthUser, input: { bookingId: string; channel: "card" | "transfer" | "ussd"; email?: string }) {
      if (!gateway.enabled) throw new HttpError(503, "payments_unavailable", "Payments aren't switched on yet. Please try again later.");
      const [b] = await db.select().from(bookings).where(and(eq(bookings.id, input.bookingId), eq(bookings.customerId, user.id)));
      if (!b) throw notFound("Booking not found");
      if (b.status !== "awaiting_payment" || b.quotation?.status !== "accepted") throw conflict("This booking isn't waiting for payment.");
      const me = await db.query.users.findFirst({ where: eq(users.id, user.id), columns: { email: true, emailVerifiedAt: true, status: true } });
      if (me?.status !== "active") throw new HttpError(403, "blocked", "Your account can't make payments. Contact Alihome support.");
      const email = input.email ?? me.email;
      if (!email) throw new HttpError(400, "email_required", "Add your email address for the payment receipt.");
      if ((await kv.incr(`rl:checkout:${user.id}`, 3600)) > CHECKOUTS_PER_HOUR) throw tooMany("Too many payment attempts. Try again in an hour.", 3600);
      // A verified email signs the person in, so a receipt address typed here never replaces it.
      if (input.email && input.email !== me.email && !me.emailVerifiedAt) await db.update(users).set({ email: input.email, updatedAt: new Date() }).where(eq(users.id, user.id));

      const reference = `AH-PY-${randomBytes(8).toString("hex").toUpperCase()}`;
      const amount = b.quotation.amount;
      await db.insert(payments).values({ bookingId: b.id, customerId: user.id, reference, amount, channel: input.channel });
      const r = await gateway.initialize({ email, amountKobo: amount * 100, reference, channel: input.channel, metadata: { booking: b.ref, bookingId: b.id } });
      return { ...r, reference, amount };
    },

    /**
     * Called when the customer comes back from the provider's page. Same outcome as the webhook, whichever
     * arrives first. `chargeId` is the provider's id from the return link, when there is one.
     */
    async verify(user: AuthUser, reference: string, chargeId?: string) {
      const [p] = await db.select().from(payments).where(and(eq(payments.reference, reference), eq(payments.customerId, user.id)));
      if (!p) throw notFound("Payment not found");
      if (p.status === "initialized") {
        const charge = await gateway.verify(reference, chargeId);
        await bookingService().markPaid({ ...charge, reference });
      }
      return bookingService().get(user, p.bookingId);
    },

    /**
     * The provider's webhook. Only a call the provider proves it sent is read; a charge is then checked against
     * our own record (reference, amount, currency) before anything changes.
     */
    async webhook(provider: string, raw: Buffer, headers: WebhookHeaders) {
      // Only the provider in use has a webhook address.
      if (provider !== gateway.name.toLowerCase()) throw notFound("Not found");
      const ev = await gateway.webhook(raw, headers);
      if (!ev) throw unauthorized("Invalid signature");
      switch (ev.kind) {
        case "charge":
          await bookingService().markPaid(ev.charge);
          break;
        case "refund": {
          const which = ev.reference ? eq(payments.reference, ev.reference) : eq(payments.gatewayTx, ev.chargeId ?? "");
          // Any refund we were tracking, also one parked for the admin: the notice says how it really ended.
          // One the admin already settled by hand stays settled.
          const [p] = await db
            .update(payments)
            .set({ refundState: ev.state })
            .where(and(which, sql`${payments.refundState} is not null and ${payments.refundState} <> 'manual'`))
            .returning({ id: payments.id, reference: payments.reference });
          if (ev.state === "failed" && p) log.error({ reference: p.reference }, `${gateway.name} refund failed: needs the admin`);
          if (ev.state === "failed" && p) notes.alertAdmins("A refund failed", `${gateway.name} couldn't send the refund for ${p.reference}. The customer is still waiting for their money.`, "/admin/payments");
          break;
        }
        default:
          log.info({ event: ev.event }, `${gateway.name} event ignored`);
      }
    },

    /**
     * Sends queued refunds to the provider. A row is claimed (pending → sending) before the call, so two servers,
     * or the sweep and a cancel, never send the same refund at the same time. A refused call puts it back in the
     * queue. A claim left by a server that died mid-call is retried after STALE_CLAIM when the provider refuses a
     * refund beyond the amount paid (a retry can't refund twice). Otherwise a refund whose outcome nobody knows
     * waits for the admin, who checks the provider's dashboard before sending it again.
     */
    async flushRefunds() {
      if (!gateway.enabled) return;
      const stale = new Date(Date.now() - STALE_CLAIM_MS);
      /** Parks a refund on the admin desk: it stops retrying until a person has looked. */
      const park = async (id: string, reference: string) => {
        await db.update(payments).set({ refundState: "pending", refundAttempts: MAX_REFUND_ATTEMPTS }).where(and(eq(payments.id, id), eq(payments.refundState, "sending")));
        log.error({ reference }, "Refund outcome unknown: needs the admin");
        notes.alertAdmins("A refund needs checking", `${gateway.name} didn't answer when the refund for ${reference} was sent, so it may or may not have gone through. Check the ${gateway.name} dashboard before sending it again.`, "/admin/payments");
      };
      if (!gateway.refundRetrySafe) {
        const lost = await db
          .select({ id: payments.id, reference: payments.reference })
          .from(payments)
          .where(and(eq(payments.refundState, "sending"), lt(payments.refundTryAt, stale), lt(payments.refundAttempts, MAX_REFUND_ATTEMPTS)));
        for (const p of lost) await park(p.id, p.reference);
      }
      const due = await db
        .select({ id: payments.id })
        .from(payments)
        .where(and(or(eq(payments.refundState, "pending"), and(eq(payments.refundState, "sending"), lt(payments.refundTryAt, stale))), lt(payments.refundAttempts, MAX_REFUND_ATTEMPTS)))
        .limit(20);
      for (const { id } of due) {
        const [p] = await db
          .update(payments)
          .set({ refundState: "sending", refundTryAt: new Date(), refundAttempts: sql`${payments.refundAttempts} + 1` })
          .where(and(eq(payments.id, id), lt(payments.refundAttempts, MAX_REFUND_ATTEMPTS), or(eq(payments.refundState, "pending"), and(eq(payments.refundState, "sending"), lt(payments.refundTryAt, stale)))))
          .returning();
        if (!p) continue;
        try {
          await gateway.refund({ reference: p.reference, chargeId: p.gatewayTx, amountKobo: (p.refunded ?? p.amount) * 100 });
          await db.update(payments).set({ refundState: "sent" }).where(and(eq(payments.id, p.id), eq(payments.refundState, "sending")));
        } catch (err) {
          if (!gateway.refundRetrySafe && (err as GatewayError).uncertain) {
            await park(p.id, p.reference);
            continue;
          }
          await db.update(payments).set({ refundState: "pending" }).where(and(eq(payments.id, p.id), eq(payments.refundState, "sending")));
          const last = p.refundAttempts >= MAX_REFUND_ATTEMPTS;
          log[last ? "error" : "warn"]({ err, reference: p.reference, attempt: p.refundAttempts }, last ? "Refund gave up: needs the admin" : "Refund failed, will retry");
        }
      }
    },

    /**
     * Refunds that need a person: the provider refused them (webhook), or the sweep gave up after MAX_REFUND_ATTEMPTS.
     * Until one is handled the customer hasn't got their money back, so the admin desk shows them first.
     */
    async refundIssues() {
      const rows = await db
        .select({ p: payments, ref: bookings.ref, title: bookings.title, customer: users.name })
        .from(payments)
        .innerJoin(bookings, eq(bookings.id, payments.bookingId))
        .innerJoin(users, eq(users.id, payments.customerId))
        .where(or(eq(payments.refundState, "failed"), and(sql`${payments.refundState} in ('pending', 'sending')`, gte(payments.refundAttempts, MAX_REFUND_ATTEMPTS))))
        .orderBy(desc(payments.settledAt))
        .limit(100);
      return rows.map(({ p, ref, title, customer }) => ({
        id: p.id,
        bookingId: p.bookingId,
        bookingRef: ref,
        title,
        customer,
        reference: p.reference,
        amount: p.refunded ?? p.amount,
        state: p.refundState === "failed" ? ("failed" as const) : ("gave_up" as const),
        attempts: p.refundAttempts,
        at: (p.settledAt ?? p.createdAt).toISOString(),
      }));
    },

    /** The admin sends a stuck refund to the provider again (after fixing the cause, or the provider being down). */
    async retryRefund(id: string) {
      const [p] = await db
        .update(payments)
        .set({ refundState: "pending", refundAttempts: 0, refundTryAt: null })
        .where(and(eq(payments.id, id), or(eq(payments.refundState, "failed"), and(sql`${payments.refundState} in ('pending', 'sending')`, gte(payments.refundAttempts, MAX_REFUND_ATTEMPTS)))))
        .returning({ id: payments.id, reference: payments.reference });
      if (!p) throw conflict("This refund isn't stuck.");
      void this.flushRefunds().catch((err) => log.error({ err }, "Refund flush failed"));
      return p;
    },

    /** The admin refunded it another way (from the provider's dashboard, or by bank transfer): stop tracking it as stuck. */
    async refundDoneByHand(id: string) {
      const [p] = await db
        .update(payments)
        .set({ refundState: "manual" })
        .where(and(eq(payments.id, id), or(eq(payments.refundState, "failed"), and(sql`${payments.refundState} in ('pending', 'sending')`, gte(payments.refundAttempts, MAX_REFUND_ATTEMPTS)))))
        .returning({ id: payments.id, reference: payments.reference });
      if (!p) throw conflict("This refund isn't stuck.");
      return p;
    },

    /** Nigerian banks for the payout form. Changes rarely, so cached for a day. */
    banks: () => cache.wrap(`${gateway.name.toLowerCase()}:banks`, 86_400, () => gateway.banks()),

    async bankAccounts(user: AuthUser) {
      const rows = await db.select().from(bankAccounts).where(eq(bankAccounts.providerId, user.id)).orderBy(bankAccounts.createdAt);
      return rows.map(bankDTO);
    },

    /** Adds a payout account. The holder's name is looked up from the bank, so a typo can't send money elsewhere. */
    async addBankAccount(user: AuthUser, input: { bankCode: string; accountNumber: string }) {
      const bank = (await this.banks()).find((b) => b.code === input.bankCode);
      if (!bank) throw badRequest("Choose your bank from the list");
      const count = await db.$count(bankAccounts, eq(bankAccounts.providerId, user.id));
      if (count >= MAX_BANK_ACCOUNTS) throw conflict(`You can keep up to ${MAX_BANK_ACCOUNTS} bank accounts. Remove one first.`);
      if ((await kv.incr(`rl:bank-resolve:${user.id}`, 3600)) > 10) throw tooMany("Too many account checks. Try again in an hour.", 3600);
      const holder = await gateway.resolveAccount(input.accountNumber, input.bankCode);
      await db
        .insert(bankAccounts)
        .values({ providerId: user.id, bankCode: bank.code, bankName: bank.name, accountNumber: input.accountNumber, holder: holder.slice(0, 120) })
        .onConflictDoNothing();
      return this.bankAccounts(user);
    },

    async removeBankAccount(user: AuthUser, id: string) {
      // Ownership first, so someone else's account id answers 404 like one that doesn't exist.
      const [mine] = await db.select({ id: bankAccounts.id }).from(bankAccounts).where(and(eq(bankAccounts.id, id), eq(bankAccounts.providerId, user.id)));
      if (!mine) throw notFound("Bank account not found");
      const pending = await db.$count(walletEntries, and(eq(walletEntries.bankAccountId, id), eq(walletEntries.status, "pending")));
      if (pending) throw conflict("A withdrawal to this account is still being processed.");
      await db.delete(bankAccounts).where(and(eq(bankAccounts.id, id), eq(bankAccounts.providerId, user.id)));
      return this.bankAccounts(user);
    },

    /**
     * The provider's wallet, in the frontend's shape. available: what can be withdrawn now. pending: withdrawals
     * waiting for the admin. held: money paid for their jobs that Alihome still holds (net of commission).
     */
    async wallet(user: AuthUser) {
      const lagosMonth = sql`date_trunc('month', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos'`;
      const [avail, [pend], held, [month], rows] = await Promise.all([
        available(db, user.id),
        db.select({ n: sql<string>`coalesce(-sum(${walletEntries.amount}), 0)` }).from(walletEntries).where(and(eq(walletEntries.providerId, user.id), eq(walletEntries.kind, "withdrawal"), eq(walletEntries.status, "pending"))),
        db
          .select({ amount: payments.amount })
          .from(payments)
          .innerJoin(bookings, eq(bookings.id, payments.bookingId))
          .where(and(eq(bookings.providerId, user.id), eq(payments.status, "held"), eq(payments.duplicate, false))),
        db.select({ n: sql<string>`coalesce(sum(${walletEntries.amount}), 0)` }).from(walletEntries).where(and(eq(walletEntries.providerId, user.id), eq(walletEntries.kind, "earning"), gte(walletEntries.createdAt, lagosMonth))),
        db.select().from(walletEntries).where(eq(walletEntries.providerId, user.id)).orderBy(desc(walletEntries.createdAt)).limit(50),
      ]);
      // Net of the commission each payment will pay when released (rounded per payment, as on release).
      const heldNet = held.reduce((n, p) => n + p.amount - commissionOn(p.amount), 0);
      return {
        available: avail,
        pending: Number(pend?.n ?? 0),
        held: heldNet,
        monthEarned: Number(month?.n ?? 0),
        transactions: rows.map(
          (t): WalletTxDTO => ({
            id: t.id,
            kind: t.kind,
            title: t.title,
            ref: t.ref,
            amount: t.amount,
            ...(t.gross !== null ? { gross: t.gross } : {}),
            ...(t.commission !== null ? { commission: t.commission } : {}),
            at: t.createdAt.toISOString(),
            status: t.status,
          }),
        ),
      };
    },

    /**
     * Asks for a payout. The balance is checked and reserved in one transaction under a per-provider lock,
     * so two requests at once can't both spend the same money. The admin pays it (milestone 5).
     */
    async withdraw(user: AuthUser, input: { amount: number; bankId: string }) {
      const me = await db.query.users.findFirst({ where: eq(users.id, user.id), columns: { status: true } });
      if (me?.status !== "active") throw new HttpError(403, "blocked", "Your account can't withdraw right now. Contact Alihome support.");
      const [bank] = await db.select().from(bankAccounts).where(and(eq(bankAccounts.id, input.bankId), eq(bankAccounts.providerId, user.id)));
      if (!bank) throw badRequest("Choose one of your bank accounts");
      const entry = await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"wallet:" + user.id}))`);
        const balance = await available(tx, user.id);
        if (input.amount > balance) throw new HttpError(409, "insufficient_funds", `You can withdraw up to ₦${balance.toLocaleString("en-NG")}.`);
        const [{ n }] = (await tx.execute<{ n: string }>(sql`select nextval('withdrawal_ref_seq') as n`)).rows as [{ n: string }];
        const [row] = await tx
          .insert(walletEntries)
          .values({ providerId: user.id, kind: "withdrawal", status: "pending", title: `To ${bank.bankName} ${mask(bank.accountNumber)}`, ref: `AH-WD-${n}`, amount: -input.amount, bankAccountId: bank.id })
          .returning();
        return row!;
      });
      log.info({ provider: user.id, ref: entry.ref, amount: input.amount }, "Withdrawal requested");
      notes.alertAdmins(`Withdrawal ${entry.ref}: ₦${input.amount.toLocaleString("en-NG")}`, `A provider asked to withdraw ₦${input.amount.toLocaleString("en-NG")} to ${bank.bankName}. Send the transfer, then mark it paid on the desk.`, "/admin/payments#withdrawals");
      return { id: entry.id, kind: entry.kind, title: entry.title, ref: entry.ref, amount: entry.amount, at: entry.createdAt.toISOString(), status: entry.status } satisfies WalletTxDTO;
    },
  };
}
export type PaymentService = ReturnType<typeof createPaymentService>;

import { and, inArray, lt, sql } from "drizzle-orm";
import { otpCodes, providerApplications, refreshTokens } from "./db/schema.js";
import type { Deps } from "./deps.js";
import type { BookingService } from "./modules/bookings/service.js";
import type { FeedbackService } from "./modules/feedback/service.js";
import type { NotificationService } from "./modules/notifications/service.js";
import type { PaymentService } from "./modules/payments/service.js";

const DAY = 86_400_000;

/**
 * Removes what is no longer needed: photos nobody used, old codes and sessions, and the ID documents of people
 * who were turned down 90 days ago (they were only kept in case the applicant came back).
 */
export function createHousekeeping({ db, files, log }: Deps) {
  return async (now = new Date()) => {
    const ago = (days: number) => new Date(now.getTime() - days * DAY);
    const photos = await files.sweep(now);
    await db.delete(otpCodes).where(lt(otpCodes.expiresAt, ago(2)));
    await db.delete(refreshTokens).where(lt(refreshTokens.expiresAt, ago(7)));
    const docs = await db
      .update(providerApplications)
      .set({ documents: {} })
      .where(and(inArray(providerApplications.status, ["rejected"]), lt(providerApplications.reviewedAt, ago(90)), sql`${providerApplications.documents} <> '{}'::jsonb`))
      .returning({ id: providerApplications.id });
    if (photos || docs.length) log.info({ photos, documents: docs.length }, "Housekeeping");
  };
}

/**
 * Background sweep, once a minute: releases held money 3 days after a job was marked done, retries refunds
 * the payment provider hasn't accepted yet, closes requests nobody finished, reminds people about jobs, quotes, payments and disputes, and emails
 * them about unread messages; housekeeping once an hour. Each piece re-checks its rows under a lock, so it is safe to
 * run twice or on several servers at once. One piece failing doesn't stop the others.
 */
export function startJobs(deps: Deps, s: { bookings: BookingService; payments: PaymentService; feedback: FeedbackService; notes: NotificationService; housekeeping: () => Promise<void> }) {
  const seconds = deps.config.JOBS_INTERVAL_SECONDS;
  if (!seconds) return () => undefined;
  let running = false;
  let cleaned = 0;
  const step = async (name: string, fn: () => Promise<number | void>) => {
    try {
      const n = await fn();
      if (n) deps.log.info({ n }, name);
    } catch (err) {
      deps.log.error({ err }, `Background job failed: ${name}`);
    }
  };
  const tick = async () => {
    // A slow round is never overlapped by the next one on this server.
    if (running) return;
    running = true;
    await step("Released held payments automatically", () => s.bookings.releaseDue());
    await step("Sent queued refunds", () => s.payments.flushRefunds());
    await step("Closed stale requests", () => s.bookings.expireStale());
    await step("Reminded providers about disputes", () => s.feedback.remindDisputes());
    await step("Sent booking reminders", () => s.bookings.remindDue());
    await step("Emailed unread messages", () => s.notes.nudgeUnread());
    if (Date.now() - cleaned > 3_600_000) {
      cleaned = Date.now();
      await step("Housekeeping", () => s.housekeeping());
    }
    running = false;
  };
  const first = setTimeout(tick, 5_000).unref();
  const every = setInterval(tick, seconds * 1000).unref();
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
}

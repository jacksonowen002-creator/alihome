import type { Deps } from "./deps.js";
import type { BookingService } from "./modules/bookings/service.js";
import type { PaymentService } from "./modules/payments/service.js";

/**
 * Background sweep, once a minute: releases held money 3 days after a job was marked done, and retries
 * refunds Paystack hasn't accepted yet. Each piece re-checks its rows under a lock, so it is safe to run
 * twice or on several servers at once; a slow round is never overlapped by the next one on this server.
 */
export function startJobs(deps: Deps, bookings: BookingService, payments: PaymentService) {
  const seconds = deps.config.JOBS_INTERVAL_SECONDS;
  if (!seconds) return () => undefined;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const released = await bookings.releaseDue();
      if (released) deps.log.info({ released }, "Released held payments automatically");
      await payments.flushRefunds();
    } catch (err) {
      deps.log.error({ err }, "Background sweep failed");
    } finally {
      running = false;
    }
  };
  const first = setTimeout(tick, 5_000).unref();
  const every = setInterval(tick, seconds * 1000).unref();
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
}

/** Payment policy: every job is paid through Alihome (Paystack or Flutterwave: see pay-provider.ts). Wording lives here so all screens match. */

export const CHAT_WARNING = "Never pay providers outside Alihome. Off-platform transactions are not protected by Alihome.";
export const CUSTOMER_PAY_RULE = "Pay only here in Alihome. If your provider asks for cash or a direct transfer, don't pay.";
export const PROVIDER_PAY_RULE = "Customers must pay through Alihome. Don't request or collect cash or direct transfers.";
export const ASK_TO_PAY = "Please pay in the Alihome app to book this job. Alihome holds the money until you confirm the work. I can't accept cash or direct transfers.";
export const ASK_TO_CONFIRM = "The job is done. Please check the work and confirm it in the Alihome app.";
export const HOLD_RULE = "Alihome holds your payment until you confirm the job, or for 3 days after the provider marks it done. Unhappy with the work? Open a dispute before then.";
export const REFUND_RULE = "Cancel before the job starts for a full refund.";

/** Complaint reason for a provider who breaks the rule. */
export const OFF_PLATFORM_REASON = "Asked to pay outside Alihome";
export const reportHref = (bookingId?: string) => `/help?${bookingId ? `booking=${bookingId}&` : ""}reason=off-platform`;

/** A provider can send one reminder (to pay, or to confirm) per booking every 24 hours. */
export const REMIND_EVERY_MS = 24 * 36e5;

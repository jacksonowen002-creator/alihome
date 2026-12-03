/** Payment policy: every job is paid through Alihome (Paystack). Wording lives here so all screens match. */

export const CHAT_WARNING = "Never pay providers outside Alihome. Off-platform transactions are not protected by Alihome.";
export const CUSTOMER_PAY_RULE = "Pay only here in Alihome. If your provider asks for cash or a direct transfer, don't pay.";
export const PROVIDER_PAY_RULE = "Customers must pay through Alihome. Don't request or collect cash or direct transfers.";
export const ASK_TO_PAY = "Please pay for this job in the Alihome app. I can't accept cash or direct transfers.";

/** Complaint reason for a provider who breaks the rule. */
export const OFF_PLATFORM_REASON = "Asked to pay outside Alihome";
export const reportHref = (bookingId?: string) => `/help?${bookingId ? `booking=${bookingId}&` : ""}reason=off-platform`;

/** A provider can send one payment reminder per booking every 24 hours. */
export const REMIND_EVERY_MS = 24 * 36e5;

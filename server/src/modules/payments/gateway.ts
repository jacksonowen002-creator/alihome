import { HttpError } from "../../lib/errors.js";

/**
 * A charge as the payment provider reports it, in one shape for every provider. `amount` is in kobo and
 * `status` is "success" only when the money really arrived. `id` is the provider's own id for the charge.
 */
export type Charge = { reference: string; status: string; amount: number; currency: string; channel?: string; paid_at?: string | null; id?: string };

/** What a webhook call means, after its sender has been checked. */
export type WebhookEvent =
  | { kind: "charge"; charge: Charge }
  /** The refund reached the customer, or the provider couldn't send it. Matched by our reference or the provider's charge id. */
  | { kind: "refund"; reference?: string; chargeId?: string; state: "processed" | "failed" }
  | { kind: "ignored"; event: string };

export type WebhookHeaders = Record<string, string | string[] | undefined>;

/** The payment provider (Paystack or Flutterwave). Everything provider-specific stays behind this. */
export interface Gateway {
  /** Shown to admins and written in logs. */
  readonly name: "Paystack" | "Flutterwave";
  readonly enabled: boolean;
  /**
   * True when asking for the same refund twice can never pay twice (the provider refuses the second one).
   * False: a refund whose outcome is unknown (timeout, crash mid-call) waits for the admin instead of retrying.
   */
  readonly refundRetrySafe: boolean;
  initialize(p: { email: string; amountKobo: number; reference: string; channel: "card" | "transfer" | "ussd"; metadata: Record<string, string> }): Promise<{ authorizationUrl: string; accessCode?: string }>;
  /** `chargeId`: the provider's id from the return link, when it gave one. The answer is always for `reference`. */
  verify(reference: string, chargeId?: string): Promise<Charge>;
  /** Refunds part or all of a charge. The provider pays it out later and reports back by webhook. */
  refund(p: { reference: string; chargeId: string | null; amountKobo: number }): Promise<void>;
  banks(): Promise<{ code: string; name: string }[]>;
  resolveAccount(accountNumber: string, bankCode: string): Promise<string>;
  /** Checks that the call came from the provider and reads it. null: not from the provider. */
  webhook(raw: Buffer, headers: WebhookHeaders): Promise<WebhookEvent | null>;
}

export const unavailable = () => new HttpError(503, "payments_unavailable", "Payments aren't switched on yet. Please try again later.");
export const upstream = () => new HttpError(502, "payment_provider", "The payment service didn't answer. Please try again in a minute.");

/** Details kept on a provider error for our own handling. Never sent to clients. */
export type GatewayError = HttpError & { providerStatus?: number; providerMessage?: string; uncertain?: boolean };

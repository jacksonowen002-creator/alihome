import { createHmac, timingSafeEqual } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import type { Config } from "../../config.js";
import { HttpError } from "../../lib/errors.js";

/** What Paystack says about a charge (webhook `data` or /transaction/verify). Amounts are in kobo. */
export type Charge = { reference: string; status: string; amount: number; currency: string; channel?: string; paid_at?: string | null };

export interface Paystack {
  readonly enabled: boolean;
  initialize(p: { email: string; amountKobo: number; reference: string; channels: string[]; metadata: Record<string, string> }): Promise<{ authorizationUrl: string; accessCode: string }>;
  verify(reference: string): Promise<Charge>;
  /** Refunds part or all of a transaction. Paystack processes it asynchronously and reports back by webhook. */
  refund(reference: string, amountKobo: number): Promise<void>;
  banks(): Promise<{ code: string; name: string }[]>;
  resolveAccount(accountNumber: string, bankCode: string): Promise<string>;
  /** x-paystack-signature is HMAC-SHA512 of the raw body with the secret key. */
  validSignature(raw: Buffer, signature: string | undefined): boolean;
}

const unavailable = () => new HttpError(503, "payments_unavailable", "Payments aren't switched on yet. Please try again later.");
const upstream = () => new HttpError(502, "payment_provider", "The payment service didn't answer. Please try again in a minute.");

/** Thin client over Paystack's REST API: timeouts, no retries on writes, and nothing from Paystack echoed to clients. */
export function createPaystack(config: Config, log: FastifyBaseLogger): Paystack {
  const key = config.PAYSTACK_SECRET_KEY;
  const base = config.PAYSTACK_BASE_URL.replace(/\/$/, "");

  async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    if (!key) throw unavailable();
    let res: Response;
    try {
      res = await fetch(base + path, {
        method,
        headers: { authorization: `Bearer ${key}`, ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      log.error({ err, path }, "Paystack unreachable");
      throw upstream();
    }
    const json = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: T } | null;
    if (!res.ok || !json?.status) {
      log.warn({ path, status: res.status, message: json?.message }, "Paystack refused the request");
      throw Object.assign(upstream(), { paystackStatus: res.status, paystackMessage: json?.message });
    }
    return json.data as T;
  }

  return {
    enabled: !!key,
    async initialize(p) {
      const d = await call<{ authorization_url: string; access_code: string }>("POST", "/transaction/initialize", {
        email: p.email,
        amount: p.amountKobo,
        currency: "NGN",
        reference: p.reference,
        channels: p.channels,
        metadata: p.metadata,
        ...(config.PAYSTACK_CALLBACK_URL ? { callback_url: config.PAYSTACK_CALLBACK_URL } : {}),
      });
      return { authorizationUrl: d.authorization_url, accessCode: d.access_code };
    },
    verify: (reference) => call<Charge>("GET", `/transaction/verify/${encodeURIComponent(reference)}`),
    async refund(reference, amountKobo) {
      await call("POST", "/refund", { transaction: reference, amount: amountKobo });
    },
    async banks() {
      const d = await call<{ code: string; name: string; active?: boolean; is_deleted?: boolean }[]>("GET", "/bank?country=nigeria&currency=NGN&perPage=100");
      return d.filter((b) => b.active !== false && !b.is_deleted).map((b) => ({ code: b.code, name: b.name }));
    },
    async resolveAccount(accountNumber, bankCode) {
      try {
        const d = await call<{ account_name: string }>("GET", `/bank/resolve?account_number=${accountNumber}&bank_code=${encodeURIComponent(bankCode)}`);
        return d.account_name;
      } catch (err) {
        // Paystack answers 422 when the number doesn't exist at that bank: that's the provider's typo, not an outage.
        if ((err as { paystackStatus?: number }).paystackStatus === 422) throw new HttpError(400, "bad_request", "We couldn't find that account number at this bank.");
        throw err;
      }
    },
    validSignature(raw, signature) {
      if (!key || !signature) return false;
      const expected = createHmac("sha512", key).update(raw).digest();
      const given = Buffer.from(signature, "hex");
      return given.length === expected.length && timingSafeEqual(given, expected);
    },
  };
}

import { createHmac, timingSafeEqual } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import type { Config } from "../../config.js";
import { badRequest, HttpError } from "../../lib/errors.js";
import { unavailable, upstream, type Charge, type Gateway } from "./gateway.js";

const CHANNELS = { card: ["card"], transfer: ["bank_transfer"], ussd: ["ussd"] } as const;

/** Thin client over Paystack's REST API: timeouts, no retries on writes, and nothing from Paystack echoed to clients. */
export function createPaystack(config: Config, log: FastifyBaseLogger): Gateway {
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
      throw Object.assign(upstream(), { providerStatus: res.status, providerMessage: json?.message });
    }
    return json.data as T;
  }

  /** x-paystack-signature is HMAC-SHA512 of the raw body with the secret key. */
  function validSignature(raw: Buffer, signature: string | undefined) {
    if (!key || !signature) return false;
    const expected = createHmac("sha512", key).update(raw).digest();
    const given = Buffer.from(signature, "hex");
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  return {
    name: "Paystack",
    enabled: !!key,
    // Paystack refuses a refund beyond the amount paid, so sending one twice can't pay twice.
    refundRetrySafe: true,
    async initialize(p) {
      const d = await call<{ authorization_url: string; access_code: string }>("POST", "/transaction/initialize", {
        email: p.email,
        amount: p.amountKobo,
        currency: "NGN",
        reference: p.reference,
        channels: [...CHANNELS[p.channel]],
        metadata: p.metadata,
        ...(config.PAYSTACK_CALLBACK_URL ? { callback_url: config.PAYSTACK_CALLBACK_URL } : {}),
      });
      return { authorizationUrl: d.authorization_url, accessCode: d.access_code };
    },
    verify: (reference) => call<Charge>("GET", `/transaction/verify/${encodeURIComponent(reference)}`),
    async refund({ reference, amountKobo }) {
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
        if ((err as { providerStatus?: number }).providerStatus === 422) throw new HttpError(400, "bad_request", "We couldn't find that account number at this bank.");
        throw err;
      }
    },
    /** Only the signature is trusted; the charge is then checked against our own record before anything changes. */
    async webhook(raw, headers) {
      const signature = headers["x-paystack-signature"];
      if (!validSignature(raw, typeof signature === "string" ? signature : undefined)) return null;
      let body: { event?: string; data?: Record<string, unknown> };
      try {
        body = JSON.parse(raw.toString("utf8"));
      } catch {
        throw badRequest("Invalid JSON");
      }
      const data = body.data ?? {};
      if (body.event === "charge.success") return { kind: "charge", charge: data as unknown as Charge };
      if (body.event === "refund.processed" || body.event === "refund.failed")
        return { kind: "refund", reference: String(data.transaction_reference ?? ""), state: body.event === "refund.processed" ? "processed" : "failed" };
      return { kind: "ignored", event: String(body.event ?? "") };
    },
  };
}

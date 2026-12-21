import { createHmac, timingSafeEqual } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import type { Config } from "../../config.js";
import { badRequest, HttpError } from "../../lib/errors.js";
import { unavailable, upstream, type Charge, type Gateway, type GatewayError } from "./gateway.js";

/** A transaction as Flutterwave reports it (verify endpoints and the charge webhook). Amounts are in naira. */
type Tx = { id: number | string; tx_ref: string; amount: number; currency: string; status: string; payment_type?: string; created_at?: string };

const OPTIONS = { card: "card", transfer: "banktransfer", ussd: "ussd" } as const;
const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

/** Our shape for a charge: kobo, and "success" only for Flutterwave's "successful". */
const toCharge = (t: Tx): Charge => ({
  reference: t.tx_ref,
  status: t.status === "successful" ? "success" : String(t.status),
  amount: Math.round(Number(t.amount) * 100),
  currency: t.currency,
  channel: t.payment_type,
  paid_at: t.created_at ?? null,
  id: String(t.id),
});

/**
 * Thin client over Flutterwave's v3 REST API (secret key as a Bearer token): timeouts, no retries on writes,
 * and nothing from Flutterwave echoed to clients.
 */
export function createFlutterwave(config: Config, log: FastifyBaseLogger): Gateway {
  const key = config.FLUTTERWAVE_SECRET_KEY;
  const hash = config.FLUTTERWAVE_WEBHOOK_HASH;
  const base = config.FLUTTERWAVE_BASE_URL.replace(/\/$/, "");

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
      log.error({ err, path }, "Flutterwave unreachable");
      // The request may have arrived even though no answer came back.
      throw Object.assign(upstream(), { uncertain: true });
    }
    const json = (await res.json().catch(() => null)) as { status?: string; message?: string; data?: T } | null;
    if (!res.ok || json?.status !== "success") {
      log.warn({ path, status: res.status, message: json?.message }, "Flutterwave refused the request");
      throw Object.assign(upstream(), { providerStatus: res.status, providerMessage: json?.message, uncertain: res.status >= 500 });
    }
    return json.data as T;
  }

  const byId = (id: string) => call<Tx>("GET", `/transactions/${encodeURIComponent(id)}/verify`);
  const byReference = (reference: string) => call<Tx>("GET", `/transactions/verify_by_reference?tx_ref=${encodeURIComponent(reference)}`);

  /**
   * Flutterwave sends the secret hash set on its dashboard back in the `verif-hash` header. Its newer webhooks
   * sign the raw body with that hash instead (HMAC-SHA256, base64, `flutterwave-signature`). Either one is accepted.
   */
  function fromFlutterwave(raw: Buffer, headers: Record<string, string | string[] | undefined>) {
    if (!hash) return false;
    const plain = headers["verif-hash"];
    if (typeof plain === "string" && same(Buffer.from(plain), Buffer.from(hash))) return true;
    const signature = headers["flutterwave-signature"];
    return typeof signature === "string" && same(Buffer.from(signature, "base64"), createHmac("sha256", hash).update(raw).digest());
  }

  return {
    name: "Flutterwave",
    enabled: !!key,
    // Not confirmed in Flutterwave's documentation that a second refund request is refused, so none is sent blind.
    refundRetrySafe: false,

    async initialize(p) {
      const d = await call<{ link: string }>("POST", "/payments", {
        tx_ref: p.reference,
        amount: p.amountKobo / 100,
        currency: "NGN",
        redirect_url: config.FLUTTERWAVE_REDIRECT_URL ?? `${config.SITE_URL}/checkout`,
        payment_options: OPTIONS[p.channel],
        customer: { email: p.email },
        meta: p.metadata,
        customizations: { title: "Alihome" },
      });
      return { authorizationUrl: d.link };
    },

    async verify(reference, chargeId) {
      try {
        if (chargeId) {
          const t = await byId(chargeId);
          // An id from the return link is only a hint: it must belong to this payment.
          if (t.tx_ref === reference) return toCharge(t);
        }
        return toCharge(await byReference(reference));
      } catch (err) {
        // No transaction for this reference yet: the customer opened the page and hasn't paid.
        const status = (err as GatewayError).providerStatus;
        if (status === 400 || status === 404) return { reference, status: "abandoned", amount: 0, currency: "NGN" };
        throw err;
      }
    },

    async refund({ reference, chargeId, amountKobo }) {
      let t: Tx;
      try {
        t = chargeId ? await byId(chargeId) : await byReference(reference);
      } catch (err) {
        // Only looked the charge up: nothing was refunded, so trying again is safe.
        throw Object.assign(err as GatewayError, { uncertain: false });
      }
      if (t.tx_ref !== reference) throw Object.assign(upstream(), { providerMessage: "The charge doesn't belong to this payment" });
      // A full refund is sent without an amount, so it works even while partial refunds are off on the account.
      const full = Math.round(Number(t.amount) * 100) === amountKobo;
      await call("POST", `/transactions/${encodeURIComponent(String(t.id))}/refund`, { ...(full ? {} : { amount: amountKobo / 100 }), comments: `Alihome ${reference}` });
    },

    async banks() {
      const d = await call<{ code: string; name: string }[]>("GET", "/banks/NG");
      const seen = new Set<string>();
      // Flutterwave's list has stray spaces in some names, and the same code more than once.
      return d
        .map((b) => ({ code: String(b.code ?? "").trim(), name: String(b.name ?? "").trim() }))
        .filter((b) => b.code && b.name && !seen.has(b.code) && seen.add(b.code))
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    async resolveAccount(accountNumber, bankCode) {
      try {
        const d = await call<{ account_name: string }>("POST", "/accounts/resolve", { account_number: accountNumber, account_bank: bankCode });
        return d.account_name;
      } catch (err) {
        // Flutterwave answers 400 when the number doesn't exist at that bank: that's the provider's typo, not an outage.
        if ((err as GatewayError).providerStatus === 400) throw new HttpError(400, "bad_request", "We couldn't find that account number at this bank.");
        throw err;
      }
    },

    /**
     * The secret hash only proves who called. A charge is then read again from Flutterwave's API, and after that
     * checked against our own record (reference, amount, currency) before anything changes.
     */
    async webhook(raw, headers) {
      if (!fromFlutterwave(raw, headers)) return null;
      let body: Record<string, unknown>;
      try {
        body = JSON.parse(raw.toString("utf8"));
      } catch {
        throw badRequest("Invalid JSON");
      }
      const event = String(body.event ?? "");
      const data = (body.data && typeof body.data === "object" ? body.data : body) as Record<string, unknown>;

      if (event === "charge.completed") {
        if (data.id == null) return { kind: "ignored", event };
        return { kind: "charge", charge: toCharge(await byId(String(data.id))) };
      }
      // Refund notices carry no event name: they are known by their fields (TransactionId, AmountRefunded, status).
      const chargeId = data.TransactionId ?? data.transaction_id ?? data.tx_id;
      if (chargeId != null && (data.AmountRefunded ?? data.amount_refunded) != null) {
        const status = String(data.status ?? "").toLowerCase();
        if (status.startsWith("completed")) return { kind: "refund", chargeId: String(chargeId), state: "processed" };
        if (status.startsWith("failed")) return { kind: "refund", chargeId: String(chargeId), state: "failed" };
        return { kind: "ignored", event: `refund ${status}` };
      }
      return { kind: "ignored", event };
    },
  };
}

import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

export const PAYSTACK_KEY = "sk_test_" + "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6";

/**
 * A local stand-in for Paystack's REST API, so the real HTTP client is exercised: auth header, paths,
 * kobo amounts, error shapes. Tests decide what each transaction's outcome is.
 */
export async function fakePaystack() {
  const txs = new Map<string, { amount: number; email: string; channels: string[]; status: string; channel: string }>();
  const refunds: { transaction: string; amount: number }[] = [];
  const state = { failRefunds: false, calls: 0 };

  const server = createServer(async (req, res) => {
    state.calls++;
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
    const url = new URL(req.url!, "http://x");
    const send = (code: number, json: unknown) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(json));
    };
    if (req.headers.authorization !== `Bearer ${PAYSTACK_KEY}`) return send(401, { status: false, message: "Invalid key" });

    if (req.method === "POST" && url.pathname === "/transaction/initialize") {
      if (txs.has(body.reference)) return send(400, { status: false, message: "Duplicate Transaction Reference" });
      txs.set(body.reference, { amount: body.amount, email: body.email, channels: body.channels, status: "abandoned", channel: body.channels[0] });
      return send(200, { status: true, data: { authorization_url: `https://checkout.paystack.test/${body.reference}`, access_code: `ac_${body.reference}`, reference: body.reference } });
    }
    const verify = url.pathname.match(/^\/transaction\/verify\/(.+)$/);
    if (req.method === "GET" && verify) {
      const ref = decodeURIComponent(verify[1]!);
      const t = txs.get(ref);
      if (!t) return send(404, { status: false, message: "Transaction reference not found" });
      return send(200, { status: true, data: { reference: ref, status: t.status, amount: t.amount, currency: "NGN", channel: t.channel, paid_at: t.status === "success" ? new Date().toISOString() : null } });
    }
    if (req.method === "POST" && url.pathname === "/refund") {
      if (state.failRefunds) return send(500, { status: false, message: "Temporary error" });
      refunds.push({ transaction: body.transaction, amount: body.amount });
      return send(200, { status: true, data: { status: "pending" } });
    }
    if (req.method === "GET" && url.pathname === "/bank") {
      return send(200, { status: true, data: [{ code: "058", name: "Guaranty Trust Bank", active: true }, { code: "044", name: "Access Bank", active: true }, { code: "999", name: "Closed Bank", active: false }] });
    }
    if (req.method === "GET" && url.pathname === "/bank/resolve") {
      if (url.searchParams.get("account_number") === "0123456789") return send(200, { status: true, data: { account_name: "EMEKA NWOSU", account_number: "0123456789" } });
      return send(422, { status: false, message: "Could not resolve account name" });
    }
    send(404, { status: false, message: "Not found" });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    txs,
    refunds,
    state,
    /** The customer completes checkout on Paystack. */
    pay(reference: string, channel = "card") {
      const t = txs.get(reference)!;
      t.status = "success";
      t.channel = channel;
      return t;
    },
    /** A webhook body and its signature, signed like Paystack does (HMAC-SHA512 of the raw body). */
    signed(event: string, data: Record<string, unknown>, key = PAYSTACK_KEY) {
      const body = { event, data };
      return { body, signature: createHmac("sha512", key).update(JSON.stringify(body)).digest("hex") };
    },
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}

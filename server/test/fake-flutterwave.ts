import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

export const FLW_KEY = "FLWSECK_TEST-" + "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6" + "-X";
export const FLW_HASH = "alihome-test-webhook-hash-0123456789";

type Tx = { id: number; tx_ref: string; amount: number; currency: string; status: string; payment_type: string; created_at: string; email: string; options: string; redirect: string };

/**
 * A local stand-in for Flutterwave's v3 REST API, so the real HTTP client is exercised: auth header, paths,
 * naira amounts, error shapes. Tests decide what each transaction's outcome is.
 */
export async function fakeFlutterwave() {
  /** Checkouts opened, by tx_ref. A transaction exists on Flutterwave only once the customer tried to pay. */
  const opened = new Map<string, Tx>();
  const txs = new Map<number, Tx>();
  const refunds: { id: number; amount?: number; comments?: string }[] = [];
  const state = { refundAnswer: 200, calls: 0, nextId: 4_100_000 };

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
    const ok = (message: string, data: unknown) => send(200, { status: "success", message, data });
    const no = (code: number, message: string) => send(code, { status: "error", message, data: null });
    if (req.headers.authorization !== `Bearer ${FLW_KEY}`) return no(401, "Invalid authorization key");

    if (req.method === "POST" && url.pathname === "/payments") {
      opened.set(body.tx_ref, { id: 0, tx_ref: body.tx_ref, amount: Number(body.amount), currency: body.currency, status: "pending", payment_type: "card", created_at: "", email: body.customer?.email, options: body.payment_options, redirect: body.redirect_url });
      return ok("Hosted Link", { link: `https://checkout.flutterwave.test/v3/hosted/pay/${body.tx_ref}` });
    }
    const verify = url.pathname.match(/^\/transactions\/(\d+)\/verify$/);
    if (req.method === "GET" && verify) {
      const t = txs.get(Number(verify[1]));
      return t ? ok("Transaction fetched successfully", t) : no(400, "No transaction was found for this id");
    }
    if (req.method === "GET" && url.pathname === "/transactions/verify_by_reference") {
      const t = [...txs.values()].reverse().find((x) => x.tx_ref === url.searchParams.get("tx_ref"));
      return t ? ok("Transaction fetched successfully", t) : no(400, "No transaction was found for this id");
    }
    const refund = url.pathname.match(/^\/transactions\/(\d+)\/refund$/);
    if (req.method === "POST" && refund) {
      if (state.refundAnswer !== 200) return no(state.refundAnswer, state.refundAnswer >= 500 ? "Gateway timeout" : "Partial refunds are not enabled on this account");
      if (!txs.has(Number(refund[1]))) return no(400, "Transaction not found");
      refunds.push({ id: Number(refund[1]), ...(body.amount !== undefined ? { amount: body.amount } : {}), comments: body.comments });
      return ok("Transaction refund initiated", { id: 75_923, tx_id: Number(refund[1]), amount_refunded: body.amount, status: "completed", destination: "payment_source" });
    }
    if (req.method === "GET" && url.pathname === "/banks/NG") {
      return ok("Banks fetched successfully", [{ id: 137, code: "058", name: "GTBank Plc" }, { id: 191, code: "044", name: "Access Bank" }, { id: 192, code: "044", name: "Access Bank (duplicate)" }]);
    }
    if (req.method === "POST" && url.pathname === "/accounts/resolve") {
      if (body.account_number === "0690000032" && body.account_bank === "044") return ok("Account details fetched", { account_number: "0690000032", account_name: "EMEKA NWOSU" });
      return no(400, "invalid account number provided");
    }
    no(404, "Not found");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    opened,
    txs,
    refunds,
    state,
    /** The customer tries to pay on Flutterwave's page: a transaction now exists, with this outcome. */
    pay(reference: string, over: Partial<Tx> = {}) {
      const t = { ...opened.get(reference)!, id: ++state.nextId, status: "successful", created_at: new Date().toISOString(), ...over };
      txs.set(t.id, t);
      return t;
    },
    /** A charge webhook as Flutterwave sends it, with the secret hash in `verif-hash`. */
    charged(t: { id: number; tx_ref: string; amount: number; status: string }, hash = FLW_HASH) {
      return { body: { event: "charge.completed", data: { id: t.id, tx_ref: t.tx_ref, amount: t.amount, currency: "NGN", status: t.status, payment_type: "card" } }, headers: { "verif-hash": hash } };
    },
    /** A refund notice: no event name, known by its fields. */
    refunded(id: number, status = "completed", hash = FLW_HASH) {
      return { body: { id: 89_074, AmountRefunded: 45_000, status, FlwRef: "FLW-MOCK-1", destination: "payment_source", TransactionId: id }, headers: { "verif-hash": hash } };
    },
    /** The newer way Flutterwave signs webhooks: HMAC-SHA256 of the raw body with the secret hash, base64. */
    signature: (body: unknown, hash = FLW_HASH) => createHmac("sha256", hash).update(JSON.stringify(body)).digest("base64"),
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}

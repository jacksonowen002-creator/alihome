import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { noStore, parse, requireUser } from "../../lib/http.js";
import { MIN_WITHDRAWAL, type PaymentService } from "./service.js";

/**
 * Milestone 3: checkout with the payment provider (Paystack or Flutterwave), the webhook, and the provider's wallet. Amounts charged come from the accepted
 * quotation; the wallet is a ledger written only by the server (release, refund, withdrawal).
 */
export async function paymentRoutes(app: FastifyInstance, payments: PaymentService) {
  // The webhook needs the exact bytes the provider signed, so this scope keeps JSON bodies raw.
  await app.register(async (scope) => {
    scope.removeContentTypeParser("application/json");
    scope.addContentTypeParser("application/json", { parseAs: "buffer", bodyLimit: 256 * 1024 }, (_req, body, done) => done(null, body));
    for (const provider of ["paystack", "flutterwave"] as const)
      scope.post(`/v1/webhooks/${provider}`, { config: { rateLimit: false } }, async (req, reply) => {
        if (!Buffer.isBuffer(req.body)) return reply.code(400).send({ error: { code: "bad_request", message: "Invalid request" } });
        await payments.webhook(provider, req.body, req.headers);
        return reply.code(200).send({ ok: true });
      });
  });

  app.post("/v1/payments/initialize", async (req, reply) => {
    const user = requireUser(req, "customer");
    const input = parse(
      z.object({ bookingId: z.string().uuid(), channel: z.enum(["card", "transfer", "ussd"]).default("card"), email: z.string().trim().toLowerCase().email().max(254).optional() }),
      req.body,
    );
    return noStore(reply).send(await payments.initialize(user, input));
  });

  app.get("/v1/payments/verify/:reference", async (req, reply) => {
    const user = requireUser(req, "customer");
    const { reference } = parse(z.object({ reference: z.string().regex(/^AH-PY-[0-9A-F]{16}$/) }), req.params);
    // Flutterwave's return link also carries its own id for the charge.
    const { tx } = parse(z.object({ tx: z.string().regex(/^\d{1,20}$/).optional() }), req.query);
    return noStore(reply).send({ booking: await payments.verify(user, reference, tx) });
  });

  app.get("/v1/payments/banks", async (req, reply) => {
    requireUser(req, "provider");
    return reply.header("cache-control", "private, max-age=3600").send({ banks: await payments.banks() });
  });

  app.get("/v1/provider/banks", async (req, reply) => {
    const user = requireUser(req, "provider");
    return noStore(reply).send({ accounts: await payments.bankAccounts(user) });
  });

  app.post("/v1/provider/banks", async (req, reply) => {
    const user = requireUser(req, "provider");
    const input = parse(z.object({ bankCode: z.string().regex(/^[0-9A-Za-z-]{2,12}$/), accountNumber: z.string().regex(/^\d{10}$/, "10-digit NUBAN account number") }), req.body);
    return noStore(reply).code(201).send({ accounts: await payments.addBankAccount(user, input) });
  });

  app.delete("/v1/provider/banks/:id", async (req, reply) => {
    const user = requireUser(req, "provider");
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params);
    return noStore(reply).send({ accounts: await payments.removeBankAccount(user, id) });
  });

  app.get("/v1/provider/wallet", async (req, reply) => {
    const user = requireUser(req, "provider");
    return noStore(reply).send(await payments.wallet(user));
  });

  app.post("/v1/provider/withdrawals", async (req, reply) => {
    const user = requireUser(req, "provider");
    const input = parse(z.object({ amount: z.number().int("Whole naira only").min(MIN_WITHDRAWAL, `At least ₦${MIN_WITHDRAWAL.toLocaleString()}`).max(10_000_000), bankId: z.string().uuid() }), req.body);
    return noStore(reply).code(201).send({ withdrawal: await payments.withdraw(user, input) });
  });
}

/**
 * The payment provider named on the site and on the admin desk. The API decides which one really takes the
 * money (PAYMENT_PROVIDER on the server): keep the two the same. Set NEXT_PUBLIC_PAYMENT_PROVIDER=paystack to
 * go back to Paystack.
 */
const PROVIDERS = {
  paystack: { name: "Paystack", mark: "ps", tint: "#0BA4DB", dashboard: "https://dashboard.paystack.com", refundWait: "10 working days" },
  // Flutterwave: card refunds take 3 to 15 days, refunds to a bank account about a day.
  flutterwave: { name: "Flutterwave", mark: "fw", tint: "#0B1F3A", dashboard: "https://app.flutterwave.com", refundWait: "15 working days" },
} as const;

const provider = PROVIDERS[process.env.NEXT_PUBLIC_PAYMENT_PROVIDER === "paystack" ? "paystack" : "flutterwave"];

export const PAY_NAME: string = provider.name;
/** Two letters and a colour for the small tile on the checkout (not the provider's logo). */
export const PAY_MARK: string = provider.mark;
export const PAY_TINT: string = provider.tint;
/** Where the admin looks a payment or refund up. */
export const PAY_DASHBOARD: string = provider.dashboard;
/** The longest a refund usually takes to show at the customer's bank. */
export const REFUND_WAIT: string = provider.refundWait;

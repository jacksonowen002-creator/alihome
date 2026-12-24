import type { Booking, BookingStatus, Customer, DB, Payment } from "./types";
import { getListing, getProvider } from "@/lib/catalog";
import { AUTO_RELEASE_DAYS } from "@/lib/data/rules";

/* ---------- formatting ---------- */

export const naira = (n: number) => `₦${(Math.round(n) || 0).toLocaleString("en-NG")}`; // `|| 0` turns -0 into 0

const d = (iso: string) => new Date(iso);
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export const fmtTime = (iso: string) => d(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
export const fmtClock = (iso: string) => d(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
/** "Fri, 28 Nov" */
export const fmtDay = (iso: string) => {
  const x = d(iso);
  return `${x.toLocaleDateString("en-GB", { weekday: "short" })}, ${x.getDate()} ${x.toLocaleDateString("en-GB", { month: "short" })}`;
};
/** "28 Nov" */
export const fmtShort = (iso: string) => `${d(iso).getDate()} ${d(iso).toLocaleDateString("en-GB", { month: "short" })}`;
/** "28 Nov 2026" */
export const fmtLong = (iso: string) => `${fmtShort(iso)} ${d(iso).getFullYear()}`;
/** "Fri, 28 Nov · 9:00 AM" */
export const fmtDayTime = (iso: string) => `${fmtDay(iso)} · ${fmtTime(iso)}`;
/** "Today · 2:00 PM", "Tomorrow · 9:00 AM", or "Fri, 28 Nov · 9:00 AM" */
export function fmtWhen(iso: string, now = new Date()) {
  const x = d(iso);
  const tmr = new Date(now.getTime() + 864e5);
  const ytd = new Date(now.getTime() - 864e5);
  if (sameDay(x, now)) return `Today · ${fmtTime(iso)}`;
  if (sameDay(x, tmr)) return `Tomorrow · ${fmtTime(iso)}`;
  if (sameDay(x, ytd)) return `Yesterday · ${fmtTime(iso)}`;
  return fmtDayTime(iso);
}
/** "2m", "1h", "Yesterday", "3d", "28 Nov" */
export function fmtAgo(iso: string, now = new Date()) {
  const m = Math.max(0, Math.round((now.getTime() - d(iso).getTime()) / 6e4));
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  if (m < 60 * 24 && sameDay(d(iso), now)) return `${Math.round(m / 60)}h`;
  if (sameDay(d(iso), new Date(now.getTime() - 864e5))) return "Yesterday";
  if (m < 60 * 24 * 7) return `${Math.max(1, Math.round(m / 1440))}d`;
  return fmtShort(iso);
}
/** Combine a yyyy-mm-dd and "9:00 AM" into ISO. */
export function joinDateTime(date: string, time: string) {
  const [, hh, mm, ap] = /(\d+):(\d+)\s*(AM|PM)/i.exec(time) ?? [];
  let h = Number(hh) % 12;
  if (/pm/i.test(ap ?? "")) h += 12;
  const x = new Date(`${date}T00:00:00`);
  x.setHours(h, Number(mm || 0), 0, 0);
  return x.toISOString();
}
export const initials = (name: string) => name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
export const shortName = (name: string) => {
  const [a, b] = name.split(" ");
  return b ? `${a} ${b[0]}.` : a;
};
/** When the job is: the quotation's date until it is accepted, then the booked time (which both sides can move). */
export const jobDate = (b: Booking) => (b.quotation?.status === "pending" ? b.quotation.date : b.date);
/** "4.9", or "New" while there are no reviews yet. */
export const rate = (rating: number) => (rating > 0 ? rating.toFixed(1) : "New");
export const bookingNo = (id: string) => `#${id.split("-").pop()}`;

/* ---------- status ---------- */

export const CUSTOMER_STATUS: Record<BookingStatus, { label: string; badge: string }> = {
  requested: { label: "Quote pending", badge: "b-amber" },
  quoted: { label: "Quote received", badge: "b-amber" },
  scheduled: { label: "Scheduled", badge: "b-blue" },
  in_progress: { label: "In progress", badge: "b-teal" },
  disputed: { label: "Disputed", badge: "b-red" },
  awaiting_payment: { label: "Awaiting payment", badge: "b-red" },
  completed: { label: "Completed", badge: "b-navy" },
  cancelled: { label: "Cancelled", badge: "b-gray" },
  declined: { label: "Declined", badge: "b-gray" },
};

export const PROVIDER_STATUS: Record<BookingStatus, { label: string; badge: string }> = {
  requested: { label: "New", badge: "b-amber" },
  quoted: { label: "Quote sent", badge: "b-blue" },
  scheduled: { label: "Scheduled", badge: "b-blue" },
  in_progress: { label: "In progress", badge: "b-teal" },
  disputed: { label: "Disputed", badge: "b-red" },
  awaiting_payment: { label: "Awaiting payment", badge: "b-amber" },
  completed: { label: "Paid", badge: "b-navy" },
  cancelled: { label: "Cancelled", badge: "b-gray" },
  declined: { label: "Declined", badge: "b-gray" },
};

export const isActive = (b: Booking) => ["requested", "quoted", "awaiting_payment", "scheduled", "in_progress", "disputed"].includes(b.status);

/* ---------- lookups ---------- */

/** The booking's customer. Someone who deleted their account is no longer in the list, but their bookings are. */
export const customerOf = (db: DB, b: Booking): Customer =>
  db.customers.find((c) => c.id === b.customerId) ?? { id: b.customerId, name: b.customerName ?? "Former customer", phone: "", email: "", state: "", area: b.area, since: b.date };
export const providerOf = (b: Booking) => getProvider(b.providerId);
export const listingOf = (b: Booking) => getListing(b.listingSlug);
export const coverOf = (b: Booking) => b.photos[0] ?? listingOf(b)?.image ?? "/design/banner_cleaner.jpg";
export const eventAt = (b: Booking, type: Booking["events"][number]["type"]) => b.events.find((e) => e.type === type)?.at;
export const threadId = (customerId: string, providerId: string) => `${customerId}__${providerId}`;
export const COMMISSION = 0.1;

/** What the provider gets: amount − refund − commission. */
export const providerNet = (p: Payment) => p.amount - (p.refunded ?? 0) - p.commission;
/** What the customer really paid after any refund. */
export const netPaid = (p?: Payment) => (p ? p.amount - (p.refunded ?? 0) : 0);
export const PAYMENT_STATUS = {
  held: { label: "Held by Alihome", badge: "b-amber" },
  released: { label: "Released", badge: "b-teal" },
  refunded: { label: "Refunded", badge: "b-gray" },
} as const;
/** One line for booking screens. */
export function paymentLine(b: Booking) {
  const p = b.payment;
  if (!p) return b.status === "awaiting_payment" ? "Due now" : "When you accept the quote";
  if (p.status === "held") return "Held by Alihome";
  if (p.status === "refunded") return "Refunded in full";
  return p.refunded ? `${naira(p.refunded)} refunded` : "Released to provider";
}
/** What happened to the money on a cancelled or declined booking. */
export const cancelNote = (b: Booking) => (b.payment?.status === "refunded" ? `${naira(b.payment.amount)} is being refunded to your payment method.` : "Nothing was charged.");
/** When the held money is released if the customer does nothing. Undefined while disputed or not marked done. */
export const autoReleaseAt = (b: Booking) => (b.status === "in_progress" && b.providerDoneAt && b.payment?.status === "held" ? new Date(new Date(b.providerDoneAt).getTime() + AUTO_RELEASE_DAYS * 864e5).toISOString() : undefined);
export const openDispute = (db: DB, b: Booking) => db.complaints.find((c) => c.bookingId === b.id && c.dispute && !c.dispute.decision);
export const canDispute = (b: Booking) => b.status === "in_progress" && b.payment?.status === "held";

export function quoteExpiresIn(b: Booking, now = new Date()) {
  if (!b.quotation) return "";
  const end = new Date(b.quotation.sentAt).getTime() + b.quotation.validHours * 36e5;
  const h = Math.max(0, Math.round((end - now.getTime()) / 36e5));
  return h ? `Expires in ${h} h` : "Expired";
}

/** Timeline steps shown on the booking tracker (customer C11 and desktop). */
export function timeline(b: Booking) {
  const ev = (t: Booking["events"][number]["type"]) => eventAt(b, t);
  const amt = b.quotation ? ` · ${naira(b.quotation.amount)}` : "";
  const f = (iso?: string) => (iso ? `${fmtShort(iso)} · ${fmtTime(iso)}` : "");
  const order: BookingStatus[] = ["requested", "quoted", "awaiting_payment", "scheduled", "in_progress", "completed"];
  const i = order.indexOf(b.status === "disputed" ? "in_progress" : b.status);
  return [
    { title: "Request sent", sub: f(ev("requested")), done: true, current: false },
    {
      // Says where the quotation is now, not only where it ends up.
      title: i >= 2 ? "Quotation accepted" : b.status === "quoted" ? "Quotation received" : "Waiting for a quotation",
      sub: ev("accepted") ? `${f(ev("accepted"))}${amt}` : b.status === "quoted" ? "Review and accept it to book" : "The provider is preparing your price",
      done: i >= 2,
      current: i === 0 || i === 1,
    },
    { title: i >= 3 ? "Paid, held by Alihome" : "Pay to book the job", sub: ev("paid") ? f(ev("paid")) : i === 2 ? "Payment due" : "Held until you confirm the work", done: i >= 3, current: i === 2 },
    { title: "Provider on the way", sub: ev("on_the_way") ? f(ev("on_the_way")) : i >= 4 ? f(ev("started")) : `On ${fmtDayTime(b.date)}`, done: i >= 4, current: i === 3 },
    { title: "Job in progress", sub: b.status === "disputed" ? "Dispute under review" : ev("started") ? `Started ${fmtTime(ev("started")!)}${b.providerDoneAt ? " · marked done" : ""}` : "The provider starts the job", done: i >= 5, current: i === 4 },
    { title: i >= 5 ? "Completed, payment released" : "Confirm & release payment", sub: i >= 5 ? f(ev("released")) : "After you check the work", done: i >= 5, current: false },
  ];
}

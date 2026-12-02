import type { Booking, BookingStatus, Customer, DB } from "./types";
import { getListing, getProvider } from "@/lib/catalog";

/* ---------- formatting ---------- */

export const naira = (n: number) => `₦${Math.round(n).toLocaleString("en-NG")}`;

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
export const bookingNo = (id: string) => `#${id.split("-").pop()}`;

/* ---------- status ---------- */

export const CUSTOMER_STATUS: Record<BookingStatus, { label: string; badge: string }> = {
  requested: { label: "Quote pending", badge: "b-amber" },
  quoted: { label: "Quote received", badge: "b-amber" },
  scheduled: { label: "Scheduled", badge: "b-blue" },
  in_progress: { label: "In progress", badge: "b-teal" },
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
  awaiting_payment: { label: "Awaiting payment", badge: "b-amber" },
  completed: { label: "Paid", badge: "b-navy" },
  cancelled: { label: "Cancelled", badge: "b-gray" },
  declined: { label: "Declined", badge: "b-gray" },
};

export const isActive = (b: Booking) => ["requested", "quoted", "scheduled", "in_progress", "awaiting_payment"].includes(b.status);

/* ---------- lookups ---------- */

export const customerOf = (db: DB, b: Booking): Customer => db.customers.find((c) => c.id === b.customerId)!;
export const providerOf = (b: Booking) => getProvider(b.providerId);
export const listingOf = (b: Booking) => getListing(b.listingSlug);
export const coverOf = (b: Booking) => b.photos[0] ?? listingOf(b)?.image ?? "/design/banner_cleaner.jpg";
export const eventAt = (b: Booking, type: Booking["events"][number]["type"]) => b.events.find((e) => e.type === type)?.at;
export const threadId = (customerId: string, providerId: string) => `${customerId}__${providerId}`;
export const COMMISSION = 0.1;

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
  const order: BookingStatus[] = ["requested", "quoted", "scheduled", "in_progress", "awaiting_payment", "completed"];
  const i = order.indexOf(b.status);
  return [
    { title: "Request sent", sub: f(ev("requested")), done: true, current: false },
    {
      title: "Quotation accepted",
      sub: ev("accepted") ? `${f(ev("accepted"))}${amt}` : b.status === "quoted" ? "Review the quotation" : "Waiting for the provider's quotation",
      done: i >= 2,
      current: i === 0 || i === 1,
    },
    { title: "Provider on the way", sub: ev("on_the_way") ? f(ev("on_the_way")) : i >= 3 ? f(ev("started")) : `On ${fmtDayTime(b.date)}`, done: i >= 3, current: i === 2 },
    { title: "Job in progress", sub: ev("started") ? `Started ${fmtTime(ev("started")!)}${b.providerDoneAt ? " · marked done" : ""}` : "The provider starts the job", done: i >= 4, current: i === 3 },
    { title: i >= 5 ? "Completed & paid" : "Confirm completion & pay", sub: i >= 5 ? f(ev("paid")) : i === 4 ? "Payment due" : "After you check the work", done: i >= 5, current: i === 4 },
  ];
}

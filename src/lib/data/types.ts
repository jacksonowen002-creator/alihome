/**
 * Domain model for the Alihome frontend. The mock database in `seed.ts` and the client store
 * in `store.tsx` use these shapes; the backend API should return the same entities.
 */

export type ID = string;
export type ISO = string; // ISO-8601 date-time

export type Customer = {
  id: ID;
  name: string;
  phone: string;
  email: string;
  avatar?: string;
  state: string;
  area: string;
  since: ISO;
};

export type Address = {
  id: ID;
  label: string;
  line: string;
  short: string;
  area: string;
  icon: "home" | "building" | "heart";
  primary: boolean;
};

export type BookingStatus =
  | "requested" // customer sent a request, waiting for a quotation
  | "quoted" // official quotation sent, waiting for the customer
  | "awaiting_payment" // quotation accepted, customer must pay to book the job
  | "scheduled" // paid, money held by Alihome, job booked
  | "in_progress" // provider started the job
  | "disputed" // customer is unhappy with the work; money stays held until Alihome decides
  | "completed" // customer confirmed (or dispute decided); provider share released
  | "cancelled" // cancelled by the customer or admin
  | "declined"; // quotation or request declined

export type Quotation = {
  ref: string;
  amount: number;
  scope: string;
  notes: string;
  supplies: string;
  date: ISO; // job start (date + time)
  validHours: number;
  sentAt: ISO;
  status: "pending" | "accepted" | "declined";
};

export type BookingEventType = "requested" | "quoted" | "accepted" | "on_the_way" | "started" | "provider_done" | "confirmed" | "paid" | "cancelled" | "declined" | "reviewed" | "disputed" | "released" | "refunded" | "fix_agreed" | "reschedule";
export type BookingEvent = { type: BookingEventType; at: ISO; note?: string };

/**
 * Money is held by Alihome from payment until the customer confirms the job (or a dispute is decided).
 * `commission` is 10% of what is not refunded; the provider gets amount − refunded − commission.
 */
export type Payment = {
  ref: string;
  amount: number;
  commission: number;
  method: "card" | "transfer" | "ussd";
  at: ISO;
  status: "held" | "released" | "refunded";
  refunded?: number; // set when part or all of it went back to the customer
  settledAt?: ISO; // when it was released or refunded
};

export type Review = { stars: number; tags: string[]; text: string; photos: string[]; at: ISO; hidden?: boolean; flagged?: boolean };

export type Booking = {
  id: ID; // AH-BK-1042 (demo), or the API's id
  /** Live mode: the reference shown to people (AH-BK-1100); the id is the API's. */
  ref?: string;
  customerId: ID;
  /** Admin desk, live mode: kept on the booking because a deleted account is not in the customer list. */
  customerName?: string;
  providerId: ID;
  listingSlug: string;
  title: string;
  description: string;
  photos: string[];
  address: { label: string; line: string; short: string };
  area: string;
  date: ISO; // preferred / scheduled start
  status: BookingStatus;
  quotation?: Quotation;
  events: BookingEvent[];
  payment?: Payment;
  review?: Review;
  providerDoneAt?: ISO;
  payRemindedAt?: ISO; // last time the provider sent a payment or confirmation reminder
  cancelReason?: string;
  /** A new start time one side proposed for a booked job, waiting for the other side. */
  reschedule?: { by: "customer" | "provider"; date: ISO; note: string; at: ISO };
};

/** A question to the Alihome team (not about one booking: those are complaints). */
export type Ticket = {
  id: ID;
  ref: string; // AH-SP-300
  topic: string;
  messages: { from: "user" | "admin"; name: string; text: string; at: ISO }[];
  open: boolean;
  at: ISO;
  updatedAt: ISO;
};

export type MessageKind = "text" | "image" | "quote";
export type Message = {
  id: ID;
  threadId: ID;
  from: "customer" | "provider";
  kind: MessageKind;
  text?: string;
  src?: string;
  bookingId?: ID;
  at: ISO;
};

export type Thread = {
  id: ID;
  customerId: ID;
  providerId: ID;
  bookingId?: ID;
  unread: { customer: number; provider: number };
};

export type Announcement = { to: "customers" | "providers"; title: string; body: string; href: string };
export type Audience = "customer" | "provider";
export type NotificationKind = "quote" | "message" | "booking" | "payment" | "offer" | "review" | "request" | "payout" | "complaint";
export type Notification = {
  id: ID;
  audience: Audience;
  kind: NotificationKind;
  title: string;
  body: string;
  at: ISO;
  read: boolean;
  href: string;
};

export type WalletTx = {
  id: ID;
  kind: "earning" | "withdrawal";
  title: string;
  ref: string;
  amount: number; // signed, net to wallet
  gross?: number;
  commission?: number;
  at: ISO;
  status: "credited" | "pending" | "paid" | "rejected";
};

export type DisputeWant = "fix" | "partial" | "full";
export type DisputeDecision = "release" | "fix" | "partial" | "full";
/** One message in a dispute's conversation. Customer, provider and the Alihome team all see every message. */
export type DisputeMessage = { id: ID; from: "customer" | "provider" | "admin"; name: string; text: string; photos: string[]; at: ISO };
/** Present when the complaint was opened on a job whose payment is still held. */
export type Dispute = {
  want: DisputeWant;
  response?: { text: string; photos: string[]; at: ISO };
  decision?: { type: DisputeDecision; refund: number; note: string; at: ISO; by: "admin" | "customer" };
  /** The provider gives their side by then (absent once they have). */
  respondBy?: ISO;
  thread?: DisputeMessage[];
};

export type Complaint = {
  id: ID;
  /** Live mode: the reference shown to people (AH-CP-120). */
  ref?: string;
  bookingId: ID;
  reason: string;
  details: string;
  photos: string[];
  status: "open" | "investigating" | "refund_recorded" | "resolved";
  at: ISO;
  notes?: { who: string; at: ISO; text: string }[];
  refund?: number;
  dispute?: Dispute;
};

/** A finished job shown on a service: the place before and after, with a line about it. */
export type Work = { before: string; after: string; caption: string };

export type ProviderService = {
  id: ID;
  title: string;
  category: string;
  description: string;
  photos: string[];
  areas: string[];
  /** What the job includes, one line each. */
  includes?: string[];
  /** Before and after photos of finished jobs. */
  work?: Work[];
  /** A new service waits for the admin ("review"); the provider can pause a live one. */
  status: "live" | "draft" | "review" | "paused" | "rejected";
  /** Why the admin turned it down. */
  reviewNote?: string;
  updatedAt: ISO;
};

export type ProviderAccount = {
  id: ID;
  name: string;
  business: string;
  phone: string;
  avatar: string;
  rating: number;
  reviews: number;
  state: string;
  city: string;
  areas: string[];
  available: boolean;
  days: boolean[]; // Mon..Sun
  hours: string;
  verification: "draft" | "submitted" | "approved";
  documents: { id: "nin" | "address"; name: string; file?: string; status: "missing" | "uploaded" | "approved" }[];
  bank: { id: ID; name: string; holder: string }[];
  services: ProviderService[];
  wallet: WalletTx[];
  monthEarned: number;
  email?: string;
  /** Email copies of notifications (on unless switched off). */
  emails?: boolean;
};

/** A new provider's application, reviewed by the admin before the profile goes live. */
export type ProviderApplication = {
  /** Live: the id the server gave the application, used to ask whether it was decided. */
  id?: string;
  name: string;
  business: string;
  phone: string;
  email: string;
  category: string;
  state: string;
  city: string;
  areas: string[];
  experience: string;
  documents: { nin?: string; address?: string };
  status: "draft" | "submitted" | "approved" | "rejected";
  submittedAt?: ISO;
  reviewedAt?: ISO;
  note?: string;
};

/* ---------- admin ---------- */

export type ProviderStatus = "pending" | "verified" | "suspended" | "rejected";
/** Provider directory entry as seen by the admin (the live account is `DB.provider` for Emeka). */
export type AdminProvider = {
  id: ID; // catalog provider id, or "app" for the new application
  name: string;
  business: string;
  avatar?: string;
  phone: string;
  city: string;
  areas: string[];
  rating?: number;
  reviews?: number;
  status: ProviderStatus;
  submittedAt: ISO;
  decidedAt?: ISO;
  documents: { name: string; file: string; kind: "id" | "address" }[];
  note?: string;
};

export type Withdrawal = {
  id: ID;
  /** Live mode: the reference shown to people (AH-WD-200). */
  ref?: string;
  providerId: ID;
  providerName: string;
  avatar?: string;
  bank: string;
  amount: number;
  status: "pending" | "approved" | "paid" | "rejected";
  at: ISO;
  decidedAt?: ISO;
  /** The full bank account, only while the transfer still has to be made. */
  account?: { bank: string; number: string; holder: string };
};

/** A home page banner: a picture with words that slides by itself. Display only (`cta` and `href` are no longer shown). */
export type Banner = {
  id: ID;
  tag: string;
  title: string; // "\n" splits the two hero lines
  body: string;
  cta: string;
  href: string;
  image: string;
  status: "active" | "scheduled" | "paused";
};

export type Settings = {
  states: { name: string; live: boolean; areas: string[] }[];
  categories: { name: string; icon: string; live: boolean }[];
  banners: Banner[];
};

export type AdminData = {
  providers: AdminProvider[];
  withdrawals: Withdrawal[];
  blocked: ID[]; // blocked customer ids
  /** Monthly history before this mock period (keeps dashboard figures realistic). */
  history: { label: string; bookings: number; gmv: number }[];
  log: { at: ISO; text: string }[];
};

export type DB = {
  now: ISO; // when the seed was generated
  customers: Customer[];
  addresses: Address[];
  bookings: Booking[];
  threads: Thread[];
  messages: Message[];
  notifications: Notification[];
  complaints: Complaint[];
  favorites: string[];
  provider: ProviderAccount;
  application: ProviderApplication | null;
  /** Demo mode: messages to support, per app (live mode asks the API). */
  tickets?: (Ticket & { audience: Audience })[];
  settings: Settings;
  admin: AdminData;
};

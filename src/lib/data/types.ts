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
  | "scheduled" // quotation accepted, job booked
  | "in_progress" // provider started the job
  | "awaiting_payment" // customer confirmed completion, payment due
  | "completed" // paid through Paystack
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

export type BookingEventType = "requested" | "quoted" | "accepted" | "on_the_way" | "started" | "provider_done" | "confirmed" | "paid" | "cancelled" | "declined" | "reviewed";
export type BookingEvent = { type: BookingEventType; at: ISO; note?: string };

export type Payment = { ref: string; amount: number; commission: number; method: "card" | "transfer" | "ussd"; at: ISO };

export type Review = { stars: number; tags: string[]; text: string; photos: string[]; at: ISO; hidden?: boolean; flagged?: boolean };

export type Booking = {
  id: ID; // AH-BK-1042
  customerId: ID;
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
  payRemindedAt?: ISO; // last time the provider asked for payment in Alihome
  cancelReason?: string;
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

export type Complaint = {
  id: ID;
  bookingId: ID;
  reason: string;
  details: string;
  photos: string[];
  status: "open" | "investigating" | "refund_recorded" | "resolved";
  at: ISO;
  notes?: { who: string; at: ISO; text: string }[];
  refund?: number;
};

export type ProviderService = {
  id: ID;
  title: string;
  category: string;
  description: string;
  photos: string[];
  areas: string[];
  status: "live" | "draft" | "review";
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
};

/** A new provider's application, reviewed by the admin before the profile goes live. */
export type ProviderApplication = {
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
  providerId: ID;
  providerName: string;
  avatar?: string;
  bank: string;
  amount: number;
  status: "pending" | "approved" | "paid" | "rejected";
  at: ISO;
  decidedAt?: ISO;
};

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
  settings: Settings;
  admin: AdminData;
};

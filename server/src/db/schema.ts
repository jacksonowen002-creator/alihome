import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, integer, jsonb, pgEnum, pgSequence, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

/*
 * Milestone 1: accounts, sessions and chat. Milestone 2: listings, addresses and bookings. Milestone 3: payments and the wallet.
 * Milestone 4: complaints, disputes, reviews, notifications. The admin desk is added in milestone 5 with their own migrations (see docs/ARCHITECTURE.md). Field names follow the frontend
 * model in src/lib/data/types.ts so the switch-over is mechanical.
 */

export const userRole = pgEnum("user_role", ["customer", "provider", "admin"]);
export const userStatus = pgEnum("user_status", ["active", "blocked", "suspended"]);
export const messageKind = pgEnum("message_kind", ["text", "image", "quote", "system"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export type UserPrefs = { email?: boolean; offers?: boolean; /** Providers: working days, Monday first. */ days?: boolean[] };

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    role: userRole("role").notNull(),
    status: userStatus("status").notNull().default("active"),
    /** E.164, e.g. +2348034127790. One account per phone and role. Empty for accounts that signed up by email. */
    phone: varchar("phone", { length: 16 }),
    name: varchar("name", { length: 80 }).notNull(),
    /** Lower case. Only a verified email signs in; an unverified one (typed at checkout) is just for receipts. */
    email: varchar("email", { length: 254 }),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    avatarUrl: text("avatar_url"),
    /** What the person switched on or off: email copies of notifications, offers. Missing keys mean the default. */
    prefs: jsonb("prefs").$type<UserPrefs>().notNull().default(sql`'{}'::jsonb`),
    /** Providers: false hides their services and stops new requests (current jobs continue). */
    available: boolean("available").notNull().default(true),
    /** Set when the person deleted their account: name, contacts and photo are gone, records stay for the books. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("users_phone_role_uq").on(t.phone, t.role),
    uniqueIndex("users_verified_email_role_uq").on(t.email, t.role).where(sql`${t.emailVerifiedAt} is not null`),
    check("users_has_login", sql`${t.phone} is not null or ${t.emailVerifiedAt} is not null or ${t.deletedAt} is not null`),
  ],
);

/** One-time login codes, sent to a phone or an email. Only a peppered hash is stored. */
export const otpCodes = pgTable(
  "otp_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    phone: varchar("phone", { length: 16 }),
    email: varchar("email", { length: 254 }),
    role: userRole("role").notNull(),
    codeHash: varchar("code_hash", { length: 64 }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("otp_phone_role_idx").on(t.phone, t.role, t.createdAt),
    index("otp_email_role_idx").on(t.email, t.role, t.createdAt),
    check("otp_codes_one_target", sql`num_nonnulls(${t.phone}, ${t.email}) = 1`),
  ],
);

/**
 * Refresh tokens: opaque, hashed, rotated on every use. All tokens from one sign-in share a family;
 * presenting a token that was already rotated revokes the whole family (stolen-token detection).
 */
export const refreshTokens = pgTable(
  "refresh_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    familyId: uuid("family_id").notNull(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    rotatedAt: timestamp("rotated_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    userAgent: varchar("user_agent", { length: 200 }),
    /**
     * The phone, or `email:<address>`, that the log in code was sent to. Switching to the person's other account
     * (customer to provider and back) only reaches an account on this same phone or email. Null: signed in before
     * this was recorded, so switching asks them to log in again.
     */
    proved: varchar("proved", { length: 262 }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("refresh_token_hash_uq").on(t.tokenHash), index("refresh_family_idx").on(t.familyId)],
);

/** One conversation per customer-provider pair, as in the frontend. */
export const threads = pgTable(
  "threads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id").notNull().references(() => users.id),
    providerId: uuid("provider_id").notNull().references(() => users.id),
    /** The booking the conversation is currently about (set by the bookings module, milestone 2). */
    bookingId: uuid("booking_id"),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
    customerReadAt: timestamp("customer_read_at", { withTimezone: true }),
    providerReadAt: timestamp("provider_read_at", { withTimezone: true }),
    /** When each side was last emailed about unread messages (once until they read the conversation). */
    customerNudgedAt: timestamp("customer_nudged_at", { withTimezone: true }),
    providerNudgedAt: timestamp("provider_nudged_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("threads_pair_uq").on(t.customerId, t.providerId),
    index("threads_provider_idx").on(t.providerId, t.lastMessageAt),
    index("threads_customer_idx").on(t.customerId, t.lastMessageAt),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    threadId: uuid("thread_id").notNull().references(() => threads.id, { onDelete: "cascade" }),
    senderId: uuid("sender_id").notNull().references(() => users.id),
    kind: messageKind("kind").notNull().default("text"),
    body: text("body"),
    attachmentUrl: text("attachment_url"),
    bookingId: uuid("booking_id"),
    /** Sent by the client so a retried send doesn't create a duplicate message. */
    clientId: varchar("client_id", { length: 64 }),
    /** Looks like it shares a phone number or bank account: shown to the admin (off-platform payment policy). */
    flagged: boolean("flagged").notNull().default(false),
    /** What was found (lib/contact.ts FLAG_REASONS, or "watch:<word>" from the admin's list). Empty on messages flagged before reasons were stored. */
    flagReasons: text("flag_reasons").array().notNull().default(sql`'{}'::text[]`),
    /** An admin looked at it: "ok" (harmless) or "warned" (the sender was told). */
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewOutcome: varchar("review_outcome", { length: 10 }).$type<"ok" | "warned">(),
    createdAt: createdAt(),
  },
  (t) => [
    index("messages_thread_created_idx").on(t.threadId, t.createdAt),
    index("messages_open_flags_idx").on(t.threadId).where(sql`flagged and reviewed_at is null`),
    uniqueIndex("messages_sender_client_uq").on(t.senderId, t.clientId),
    check("messages_body_len", sql`char_length(${t.body}) <= 2000`),
  ],
);

/** Public catalog categories (admin-controlled). Read through the cache. */
export const categories = pgTable("categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 60 }).notNull().unique(),
  icon: varchar("icon", { length: 30 }).notNull(),
  live: boolean("live").notNull().default(false),
  sort: integer("sort").notNull().default(0),
});

/* ---------- milestone 2: listings, addresses, bookings ---------- */

export const listingStatus = pgEnum("listing_status", ["draft", "review", "live", "paused", "rejected", "deleted"]);

/** A provider's service page. No price by design: the only amount is the provider's quotation. */
/** A finished job the provider shows on a service: the place before and after, with a line about it. */
export type WorkRow = { before: string; after: string; caption: string };

export const listings = pgTable(
  "listings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 80 }).notNull().unique(),
    providerId: uuid("provider_id").notNull().references(() => users.id),
    title: varchar("title", { length: 100 }).notNull(),
    category: varchar("category", { length: 60 }).notNull(),
    about: text("about").notNull().default(""),
    includes: text("includes").array().notNull().default(sql`'{}'::text[]`),
    areas: text("areas").array().notNull().default(sql`'{}'::text[]`),
    image: text("image"),
    gallery: text("gallery").array().notNull().default(sql`'{}'::text[]`),
    work: jsonb("work").$type<WorkRow[]>().notNull().default(sql`'[]'::jsonb`),
    rating: integer("rating_x10").notNull().default(0),
    reviews: integer("reviews").notNull().default(0),
    /** True only while status is live: what the site shows. */
    live: boolean("live").notNull().default(false),
    /**
     * draft: not sent yet. review: waiting for the admin. live. paused: by the provider. rejected: by the admin, with
     * the reason in reviewNote; editing sends it back for review. deleted: gone for everyone, kept for old bookings.
     */
    status: listingStatus("status").notNull().default("draft"),
    reviewNote: varchar("review_note", { length: 300 }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [index("listings_provider_idx").on(t.providerId), check("listings_live_status", sql`${t.live} = (${t.status} = 'live')`)],
);

export const addressIcon = pgEnum("address_icon", ["home", "building", "heart"]);

export const addresses = pgTable(
  "addresses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    label: varchar("label", { length: 40 }).notNull(),
    line: varchar("line", { length: 200 }).notNull(),
    short: varchar("short", { length: 80 }).notNull(),
    area: varchar("area", { length: 60 }).notNull(),
    icon: addressIcon("icon").notNull().default("home"),
    primary: boolean("is_primary").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("addresses_user_idx").on(t.userId)],
);

export const bookingStatus = pgEnum("booking_status", ["requested", "quoted", "awaiting_payment", "scheduled", "in_progress", "disputed", "completed", "cancelled", "declined"]);

/** Readable references shown to people (AH-BK-1100, AH-QT-20600). Ids in URLs stay UUIDs. */
export const bookingRefSeq = pgSequence("booking_ref_seq", { startWith: 1100 });
export const quotationRefSeq = pgSequence("quotation_ref_seq", { startWith: 20600 });

/** Written only by the server. The amount is what the customer will pay (milestone 3). */
export type QuotationRow = {
  ref: string;
  amount: number;
  scope: string;
  notes: string;
  supplies: string;
  date: string;
  validHours: 24 | 48 | 168;
  sentAt: string;
  status: "pending" | "accepted" | "declined";
};

export type RescheduleRow = { by: "customer" | "provider"; date: string; note: string; at: string };

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ref: varchar("ref", { length: 20 }).notNull().unique().default(sql`'AH-BK-' || nextval('booking_ref_seq')`),
    customerId: uuid("customer_id").notNull().references(() => users.id),
    providerId: uuid("provider_id").notNull().references(() => users.id),
    listingId: uuid("listing_id").notNull().references(() => listings.id),
    title: varchar("title", { length: 100 }).notNull(),
    description: text("description").notNull(),
    photos: text("photos").array().notNull().default(sql`'{}'::text[]`),
    address: jsonb("address").$type<{ label: string; line: string; short: string }>().notNull(),
    area: varchar("area", { length: 60 }).notNull(),
    /** Preferred start; becomes the quoted start when the quotation is accepted. */
    date: timestamp("date", { withTimezone: true }).notNull(),
    status: bookingStatus("status").notNull().default("requested"),
    quotation: jsonb("quotation").$type<QuotationRow>(),
    providerDoneAt: timestamp("provider_done_at", { withTimezone: true }),
    payRemindedAt: timestamp("pay_reminded_at", { withTimezone: true }),
    cancelReason: varchar("cancel_reason", { length: 300 }),
    /** A new start time one side proposed for a booked job, waiting for the other side. */
    reschedule: jsonb("reschedule").$type<RescheduleRow>(),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("bookings_customer_idx").on(t.customerId, t.createdAt),
    index("bookings_provider_idx").on(t.providerId, t.createdAt),
    check("bookings_description_len", sql`char_length(${t.description}) <= 2000`),
  ],
);

/** Every change to a booking, in order: the timeline people see and the audit trail. */
export const bookingEvents = pgTable(
  "booking_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Insertion order: several events can share one timestamp (paid in one transaction), and must keep their order. */
    seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity(),
    bookingId: uuid("booking_id").notNull().references(() => bookings.id, { onDelete: "cascade" }),
    type: varchar("type", { length: 20 }).notNull(),
    actorId: uuid("actor_id").references(() => users.id),
    note: varchar("note", { length: 300 }),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("booking_events_booking_idx").on(t.bookingId, t.at)],
);

/* ---------- milestone 3: payments, wallet, withdrawals ---------- */

/**
 * initialized: checkout opened, not paid. held: paid, Alihome holds the money until the job is confirmed.
 * released: settled to the provider's wallet (minus commission). refunded: all of it went back to the customer.
 */
export const paymentStatus = pgEnum("payment_status", ["initialized", "held", "released", "refunded"]);
export const paymentChannel = pgEnum("payment_channel", ["card", "transfer", "ussd"]);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id").notNull().references(() => bookings.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id").notNull().references(() => users.id),
    /** Our reference, sent to the payment provider. Webhooks and verification are matched (and made idempotent) by it. */
    reference: varchar("reference", { length: 40 }).notNull().unique(),
    /** The provider's own id for the charge, saved when it is paid. Flutterwave refunds and refund notices go by it. */
    gatewayTx: varchar("gateway_tx", { length: 40 }),
    /** Whole naira, copied from the accepted quotation when checkout opens. Paystack is charged amount × 100 kobo, Flutterwave the naira amount. */
    amount: integer("amount").notNull(),
    channel: paymentChannel("channel").notNull(),
    status: paymentStatus("status").notNull().default("initialized"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    /** 10% of what was not refunded, set when the hold ends. */
    commission: integer("commission"),
    refunded: integer("refunded"),
    settledAt: timestamp("settled_at", { withTimezone: true }),
    /**
     * pending: the provider still has to be asked. sending: one server is asking now. sent: the provider accepted it.
     * processed / failed: from the refund webhook. manual: the admin refunded it outside Alihome (failed or gave up).
     */
    refundState: varchar("refund_state", { length: 12 }),
    refundAttempts: integer("refund_attempts").notNull().default(0),
    /** When a server last claimed the refund. A claim older than a few minutes (crashed mid-call) is retried. */
    refundTryAt: timestamp("refund_try_at", { withTimezone: true }),
    /** Paid when the booking no longer needed it (a second checkout tab, or paid after cancelling). Always refunded in full. */
    duplicate: boolean("duplicate").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index("payments_booking_idx").on(t.bookingId),
    // A booking is paid at most once. A second successful charge (two checkout tabs) is refunded, never held.
    uniqueIndex("payments_one_paid_per_booking_uq").on(t.bookingId).where(sql`status in ('held', 'released') or (status = 'refunded' and not duplicate)`),
    index("payments_refund_queue_idx").on(t.refundState).where(sql`refund_state in ('pending', 'sending')`),
    check("payments_amount_positive", sql`${t.amount} > 0`),
  ],
);

/** Provider payout accounts. The holder name comes from the bank (the payment provider's account lookup), not from the provider. */
export const bankAccounts = pgTable(
  "bank_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    providerId: uuid("provider_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    bankCode: varchar("bank_code", { length: 12 }).notNull(),
    bankName: varchar("bank_name", { length: 80 }).notNull(),
    accountNumber: varchar("account_number", { length: 10 }).notNull(),
    holder: varchar("holder", { length: 120 }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("bank_accounts_provider_number_uq").on(t.providerId, t.bankCode, t.accountNumber)],
);

export const walletKind = pgEnum("wallet_kind", ["earning", "withdrawal"]);
export const walletStatus = pgEnum("wallet_status", ["credited", "pending", "paid", "rejected"]);
export const withdrawalRefSeq = pgSequence("withdrawal_ref_seq", { startWith: 200 });

/**
 * The provider's wallet as a ledger: earnings are positive, withdrawals negative. The balance is the sum of
 * everything not rejected, so a pending withdrawal already reserves its money. Rows are never deleted.
 */
export const walletEntries = pgTable(
  "wallet_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    providerId: uuid("provider_id").notNull().references(() => users.id),
    kind: walletKind("kind").notNull(),
    status: walletStatus("status").notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    ref: varchar("ref", { length: 20 }).notNull(),
    /** Signed, whole naira, net to the wallet. */
    amount: integer("amount").notNull(),
    gross: integer("gross"),
    commission: integer("commission"),
    bookingId: uuid("booking_id").references(() => bookings.id),
    bankAccountId: uuid("bank_account_id").references(() => bankAccounts.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("wallet_provider_idx").on(t.providerId, t.createdAt),
    // One earning per booking, whatever retries or races happen.
    uniqueIndex("wallet_one_earning_per_booking_uq").on(t.bookingId).where(sql`kind = 'earning'`),
    check("wallet_sign", sql`(${t.kind} = 'earning' and ${t.amount} > 0) or (${t.kind} = 'withdrawal' and ${t.amount} < 0)`),
  ],
);

/* ---------- milestone 4: complaints and disputes, reviews, in-app notifications ---------- */

export const complaintStatus = pgEnum("complaint_status", ["open", "investigating", "refund_recorded", "resolved"]);
export const disputeWant = pgEnum("dispute_want", ["fix", "partial", "full"]);
export const complaintRefSeq = pgSequence("complaint_ref_seq", { startWith: 120 });

export type ComplaintNote = { who: string; at: string; text: string };
export type DisputeResponse = { text: string; photos: string[]; at: string };
export type DisputeDecisionRow = { type: "release" | "fix" | "partial" | "full"; refund: number; note: string; at: string; by: "admin" | "customer" };
/** One message in a dispute's conversation. Customer, provider and the Alihome team all see every message. */
export type DisputeMessage = { id: string; from: "customer" | "provider" | "admin"; name: string; text: string; photos: string[]; at: string };

/**
 * A customer's complaint about a booking. With `want` (opened on a job in progress whose money is held) it is
 * a dispute: the booking moves to disputed, the money stays held and the provider can answer once.
 */
export const complaints = pgTable(
  "complaints",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ref: varchar("ref", { length: 20 }).notNull().unique().default(sql`'AH-CP-' || nextval('complaint_ref_seq')`),
    bookingId: uuid("booking_id").notNull().references(() => bookings.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id").notNull().references(() => users.id),
    providerId: uuid("provider_id").notNull().references(() => users.id),
    reason: varchar("reason", { length: 80 }).notNull(),
    details: text("details").notNull(),
    photos: text("photos").array().notNull().default(sql`'{}'::text[]`),
    status: complaintStatus("status").notNull().default("open"),
    want: disputeWant("want"),
    response: jsonb("response").$type<DisputeResponse>(),
    decision: jsonb("decision").$type<DisputeDecisionRow>(),
    refund: integer("refund"),
    /** The admin's working notes, in order (milestone 5). */
    notes: jsonb("notes").$type<ComplaintNote[]>().notNull().default(sql`'[]'::jsonb`),
    /** Disputes: the conversation between both parties and the Alihome team, with photo evidence. */
    thread: jsonb("thread").$type<DisputeMessage[]>().notNull().default(sql`'[]'::jsonb`),
    /** Disputes: the provider gives their side by then. The admin decides earlier only when both agree. */
    respondBy: timestamp("respond_by", { withTimezone: true }),
    /** Disputes: when the provider was reminded to respond (once). */
    remindedAt: timestamp("reminded_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("complaints_customer_idx").on(t.customerId, t.createdAt),
    index("complaints_provider_idx").on(t.providerId, t.createdAt),
    // At most one undecided dispute per booking.
    uniqueIndex("complaints_one_open_dispute_uq").on(t.bookingId).where(sql`want is not null and decision is null`),
    check("complaints_details_len", sql`char_length(${t.details}) <= 2000`),
  ],
);

/** One review per completed booking. The listing's rating is recalculated from visible reviews. */
export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id").notNull().unique().references(() => bookings.id, { onDelete: "cascade" }),
    listingId: uuid("listing_id").notNull().references(() => listings.id),
    providerId: uuid("provider_id").notNull().references(() => users.id),
    customerId: uuid("customer_id").notNull().references(() => users.id),
    stars: integer("stars").notNull(),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    text: text("text").notNull().default(""),
    photos: text("photos").array().notNull().default(sql`'{}'::text[]`),
    /** Hidden by the admin (abuse, contact details). Hidden reviews don't count towards the rating. */
    hidden: boolean("hidden").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("reviews_listing_idx").on(t.listingId, t.createdAt), check("reviews_stars", sql`${t.stars} between 1 and 5`), check("reviews_text_len", sql`char_length(${t.text}) <= 1000`)],
);

export const notificationKind = pgEnum("notification_kind", ["quote", "message", "booking", "payment", "offer", "review", "request", "payout", "complaint"]);

/** In-app notifications (the bell). SMS, email and push copies are sent from the same rows once those accounts exist. */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    kind: notificationKind("kind").notNull(),
    title: varchar("title", { length: 120 }).notNull(),
    body: varchar("body", { length: 300 }).notNull(),
    href: varchar("href", { length: 200 }).notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt), index("notifications_unread_idx").on(t.userId).where(sql`read_at is null`)],
);

/** A browser or phone that allowed push notifications. One row per device; it follows whoever is signed in there. */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    endpoint: varchar("endpoint", { length: 1000 }).notNull().unique(),
    p256dh: varchar("p256dh", { length: 200 }).notNull(),
    auth: varchar("auth", { length: 100 }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("push_subscriptions_user_idx").on(t.userId)],
);

/** Automatic reminders already sent, so each goes out once. `key` includes the date when a job can move. */
export const bookingReminders = pgTable(
  "booking_reminders",
  {
    bookingId: uuid("booking_id").notNull().references(() => bookings.id, { onDelete: "cascade" }),
    key: varchar("key", { length: 60 }).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.bookingId, t.key] })],
);

/* ---------- milestone 5: admin desk, provider applications, site settings ---------- */

export const applicationStatus = pgEnum("application_status", ["submitted", "approved", "rejected"]);
/** KYC documents as data URLs until file storage exists (private: only the admin reads them). */
export type ApplicationDocs = { nin?: string; address?: string };

/** Someone applying to become a provider. Approval creates the provider account and a draft of its first service. */
export const providerApplications = pgTable(
  "provider_applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 80 }).notNull(),
    business: varchar("business", { length: 80 }).notNull(),
    phone: varchar("phone", { length: 16 }).notNull(),
    email: varchar("email", { length: 254 }).notNull(),
    category: varchar("category", { length: 60 }).notNull(),
    state: varchar("state", { length: 40 }).notNull(),
    city: varchar("city", { length: 60 }).notNull(),
    areas: text("areas").array().notNull().default(sql`'{}'::text[]`),
    experience: varchar("experience", { length: 40 }).notNull(),
    documents: jsonb("documents").$type<ApplicationDocs>().notNull().default(sql`'{}'::jsonb`),
    status: applicationStatus("status").notNull().default("submitted"),
    note: varchar("note", { length: 300 }),
    providerId: uuid("provider_id").references(() => users.id),
    reviewedBy: uuid("reviewed_by").references(() => users.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("applications_created_idx").on(t.createdAt),
    // One application waiting for review per phone number.
    uniqueIndex("applications_one_open_per_phone_uq").on(t.phone).where(sql`status = 'submitted'`),
  ],
);

/** Every time an admin warned someone about a chat: who, by whom, about which conversation, and why. Never edited. */
export const userWarnings = pgTable(
  "user_warnings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    adminId: uuid("admin_id").references(() => users.id, { onDelete: "set null" }),
    threadId: uuid("thread_id").references(() => threads.id, { onDelete: "set null" }),
    /** What the flagged messages were about (lib/contact.ts FLAG_REASONS, or "watch:<word>"). */
    reasons: text("reasons").array().notNull().default(sql`'{}'::text[]`),
    /** The words the person was sent. */
    note: varchar("note", { length: 300 }),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("user_warnings_user_idx").on(t.userId, t.at)],
);

/** What admins did, newest first on the desk. Never edited or deleted. */
export const adminLog = pgTable(
  "admin_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    adminId: uuid("admin_id").references(() => users.id),
    action: varchar("action", { length: 40 }).notNull(),
    target: varchar("target", { length: 80 }),
    text: varchar("text", { length: 300 }).notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("admin_log_at_idx").on(t.at)],
);

/** Site settings edited on the admin desk (states and areas, categories, home banners). One row per key. */
export const appSettings = pgTable("app_settings", {
  key: varchar("key", { length: 40 }).primaryKey(),
  value: jsonb("value").notNull(),
  updatedBy: uuid("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- uploads, favourites, support ---------- */

/**
 * Photos people uploaded (re-encoded, so no location data or hidden content survives). The file sits on the
 * server's disk under its random name; a photo nothing uses a day later is deleted.
 */
export const uploads = pgTable(
  "uploads",
  {
    name: varchar("name", { length: 60 }).primaryKey(),
    ownerId: uuid("owner_id").notNull().references(() => users.id),
    bytes: integer("bytes").notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("uploads_unused_idx").on(t.createdAt).where(sql`used_at is null`)],
);

export const favorites = pgTable(
  "favorites",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    listingId: uuid("listing_id").notNull().references(() => listings.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.listingId] })],
);

export const ticketRefSeq = pgSequence("ticket_ref_seq", { startWith: 300 });
export type TicketMessage = { from: "user" | "admin"; name: string; text: string; at: string };

/** Questions to the Alihome team that aren't about one booking (those are complaints). Visitors can write too, with an email. */
export const tickets = pgTable(
  "support_tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ref: varchar("ref", { length: 20 }).notNull().unique().default(sql`'AH-SP-' || nextval('ticket_ref_seq')`),
    userId: uuid("user_id").references(() => users.id),
    name: varchar("name", { length: 80 }).notNull(),
    email: varchar("email", { length: 254 }),
    topic: varchar("topic", { length: 60 }).notNull(),
    messages: jsonb("messages").$type<TicketMessage[]>().notNull(),
    open: boolean("open").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("tickets_open_idx").on(t.open, t.updatedAt), index("tickets_user_idx").on(t.userId)],
);

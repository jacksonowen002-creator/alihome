import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

/*
 * Milestone 1: accounts, sessions and chat. Bookings, payments, disputes and the admin desk are added in
 * later milestones with their own migrations (see docs/ARCHITECTURE.md). Field names follow the frontend
 * model in src/lib/data/types.ts so the switch-over is mechanical.
 */

export const userRole = pgEnum("user_role", ["customer", "provider", "admin"]);
export const userStatus = pgEnum("user_status", ["active", "blocked", "suspended"]);
export const messageKind = pgEnum("message_kind", ["text", "image", "quote", "system"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    role: userRole("role").notNull(),
    status: userStatus("status").notNull().default("active"),
    /** E.164, e.g. +2348034127790. One account per phone and role. */
    phone: varchar("phone", { length: 16 }).notNull(),
    name: varchar("name", { length: 80 }).notNull(),
    email: varchar("email", { length: 254 }),
    avatarUrl: text("avatar_url"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("users_phone_role_uq").on(t.phone, t.role)],
);

/** One-time login codes. Only a peppered hash is stored. */
export const otpCodes = pgTable(
  "otp_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    phone: varchar("phone", { length: 16 }).notNull(),
    role: userRole("role").notNull(),
    codeHash: varchar("code_hash", { length: 64 }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("otp_phone_role_idx").on(t.phone, t.role, t.createdAt)],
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
    createdAt: createdAt(),
  },
  (t) => [
    index("messages_thread_created_idx").on(t.threadId, t.createdAt),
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

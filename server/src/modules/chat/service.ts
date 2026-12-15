import { and, desc, eq, lt, sql } from "drizzle-orm";
import type { DB } from "../../db/client.js";
import type { Deps } from "../../deps.js";
import { CONTACT } from "../../lib/contact.js";
import { messages, threads, users } from "../../db/schema.js";
import { badRequest, forbidden, notFound, tooMany } from "../../lib/errors.js";
import type { AuthUser } from "../auth/tokens.js";

/** Same shape as the frontend's Message (src/lib/data/types.ts). */
export type MessageDTO = {
  id: string;
  threadId: string;
  from: "customer" | "provider";
  kind: "text" | "image" | "quote" | "system";
  text?: string;
  src?: string;
  bookingId?: string;
  clientId?: string;
  at: string;
};

/** Ten messages per 10 seconds per user. Generous for people, tight for scripts. */
const SEND_LIMIT = 10;
const SEND_WINDOW = 10;

/** The database or an open transaction, so booking changes and their chat messages commit together. */
export type Exec = DB | Parameters<Parameters<DB["transaction"]>[0]>[0];

export function createChatService(deps: Deps) {
  const { db, kv, realtime, files } = deps;

  type Members = { customerId: string; providerId: string };
  /** Who is in a thread. The pair never changes, so it is cached. */
  async function members(threadId: string): Promise<Members | null> {
    if (!/^[0-9a-f-]{36}$/i.test(threadId)) return null;
    const key = `thread:${threadId}:members`;
    const hit = await kv.get(key);
    if (hit) return JSON.parse(hit) as Members;
    const t = await db.query.threads.findFirst({ where: eq(threads.id, threadId), columns: { customerId: true, providerId: true } });
    if (t) await kv.set(key, JSON.stringify(t), 3600);
    return t ?? null;
  }

  /** The thread if the user is in it. Otherwise 404, the same as a thread that doesn't exist. */
  async function participant(user: AuthUser, threadId: string) {
    const m = await members(threadId);
    if (!m || (m.customerId !== user.id && m.providerId !== user.id)) throw notFound("Conversation not found");
    return { ...m, side: (m.customerId === user.id ? "customer" : "provider") as "customer" | "provider", other: m.customerId === user.id ? m.providerId : m.customerId };
  }

  const toDTO = (m: typeof messages.$inferSelect, t: Members): MessageDTO => ({
    id: m.id,
    threadId: m.threadId,
    from: m.senderId === t.customerId ? "customer" : "provider",
    kind: m.kind,
    ...(m.body ? { text: m.body } : {}),
    ...(m.attachmentUrl ? { src: m.attachmentUrl } : {}),
    ...(m.bookingId ? { bookingId: m.bookingId } : {}),
    ...(m.clientId ? { clientId: m.clientId } : {}),
    at: m.createdAt.toISOString(),
  });

  return {
    participant,

    /**
     * The conversation for a customer-provider pair, created if needed, pointed at the booking it is now about.
     * Used by the bookings module inside its transaction.
     */
    async ensureThread(exec: Exec, customerId: string, providerId: string, bookingId: string) {
      await exec.insert(threads).values({ customerId, providerId, bookingId }).onConflictDoUpdate({ target: [threads.customerId, threads.providerId], set: { bookingId } });
      const t = await exec.query.threads.findFirst({ where: and(eq(threads.customerId, customerId), eq(threads.providerId, providerId)), columns: { id: true, customerId: true, providerId: true } });
      return t!;
    },

    /**
     * A message written by the server on someone's behalf (the request text, a quotation card).
     * Not rate-limited (the booking routes are); text that looks like contact details is still flagged. Call `announce` after commit.
     */
    async insertAs(exec: Exec, t: Members & { id: string }, senderId: string, v: { kind: "text" | "image" | "quote" | "system"; body?: string; attachmentUrl?: string; bookingId?: string }, at = new Date()) {
      const [row] = await exec.insert(messages).values({ threadId: t.id, senderId, kind: v.kind, body: v.body, flagged: v.kind === "text" && !!v.body && CONTACT.test(v.body), attachmentUrl: v.attachmentUrl, bookingId: v.bookingId, createdAt: at }).returning();
      const side = senderId === t.customerId ? { lastMessageAt: at, customerReadAt: at } : { lastMessageAt: at, providerReadAt: at };
      await exec.update(threads).set(side).where(eq(threads.id, t.id));
      return toDTO(row!, t);
    },

    announce(t: Members, dtos: MessageDTO[]) {
      for (const dto of dtos) realtime.toUsers([t.customerId, t.providerId], "message:new", dto);
    },

    /** The user's conversations, newest first, with the other person, the last message and an unread count. */
    async list(user: AuthUser) {
      const me = user.id;
      const rows = await db.execute<{
        id: string; customer_id: string; provider_id: string; booking_id: string | null; last_message_at: Date | null;
        other_id: string; other_name: string; other_avatar: string | null; last_body: string | null; last_kind: string | null; last_sender: string | null; unread: number;
      }>(sql`
        select t.id, t.customer_id, t.provider_id, t.booking_id, t.last_message_at,
               o.id as other_id, o.name as other_name, o.avatar_url as other_avatar,
               lm.body as last_body, lm.kind as last_kind, lm.sender_id as last_sender,
               (select count(*)::int from ${messages} m
                 where m.thread_id = t.id and m.sender_id <> ${me}
                   and m.created_at > coalesce(case when t.customer_id = ${me} then t.customer_read_at else t.provider_read_at end, 'epoch')) as unread
        from ${threads} t
        join ${users} o on o.id = case when t.customer_id = ${me} then t.provider_id else t.customer_id end
        left join lateral (select body, kind, sender_id from ${messages} m where m.thread_id = t.id order by m.created_at desc limit 1) lm on true
        where t.customer_id = ${me} or t.provider_id = ${me}
        order by t.last_message_at desc nulls last
        limit 100`);
      return rows.rows.map((r) => ({
        id: r.id,
        bookingId: r.booking_id,
        lastMessageAt: r.last_message_at ? new Date(r.last_message_at).toISOString() : null,
        other: { id: r.other_id, name: r.other_name, avatarUrl: r.other_avatar },
        last: r.last_kind ? { kind: r.last_kind, text: r.last_body, mine: r.last_sender === me } : null,
        unread: r.unread,
      }));
    },

    /** A customer starts (or reopens) the conversation with a provider. */
    async open(user: AuthUser, providerId: string) {
      if (user.role !== "customer") throw forbidden("Only customers start conversations");
      const me = await db.query.users.findFirst({ where: eq(users.id, user.id), columns: { status: true } });
      if (me?.status !== "active") throw forbidden("Your account can't start new conversations. Contact Alihome support.");
      const p = await db.query.users.findFirst({ where: and(eq(users.id, providerId), eq(users.role, "provider")) });
      if (!p || p.status !== "active") throw notFound("Provider not found");
      const [created] = await db.insert(threads).values({ customerId: user.id, providerId }).onConflictDoNothing().returning({ id: threads.id });
      if (created) return { id: created.id, created: true };
      const t = await db.query.threads.findFirst({ where: and(eq(threads.customerId, user.id), eq(threads.providerId, providerId)) });
      return { id: t!.id, created: false };
    },

    /** Oldest first. Page backwards with `before` (an ISO time from the first message you have). */
    async history(user: AuthUser, threadId: string, before?: string, limit = 50) {
      const t = await participant(user, threadId);
      const where = before ? and(eq(messages.threadId, threadId), lt(messages.createdAt, new Date(before))) : eq(messages.threadId, threadId);
      const rows = await db.select().from(messages).where(where).orderBy(desc(messages.createdAt)).limit(limit);
      return rows.reverse().map((m) => toDTO(m, t));
    },

    /** The last messages of several conversations in one query (the apps load their whole inbox at once). */
    async recent(user: AuthUser, threadIds: string[], per: number) {
      if (!threadIds.length) return [];
      const rows = await db.execute<{ id: string; customer_id: string; provider_id: string; m: { id: string; sender_id: string; kind: MessageDTO["kind"]; body: string | null; attachment_url: string | null; booking_id: string | null; client_id: string | null; created_at: string } }>(sql`
        select t.id, t.customer_id, t.provider_id, to_jsonb(m) as m
        from ${threads} t
        cross join lateral (select * from ${messages} x where x.thread_id = t.id order by x.created_at desc limit ${per}) m
        where (t.customer_id = ${user.id} or t.provider_id = ${user.id}) and t.id in (${sql.join(threadIds.map((i) => sql`${i}`), sql`, `)})
        order by m.created_at`);
      return rows.rows.map(({ id, customer_id, m }): MessageDTO => ({
        id: m.id,
        threadId: id,
        from: m.sender_id === customer_id ? "customer" : "provider",
        kind: m.kind,
        ...(m.body ? { text: m.body } : {}),
        ...(m.attachment_url ? { src: m.attachment_url } : {}),
        ...(m.booking_id ? { bookingId: m.booking_id } : {}),
        ...(m.client_id ? { clientId: m.client_id } : {}),
        at: new Date(m.created_at).toISOString(),
      }));
    },

    /** Saves a text message or a photo and pushes it to both people's sockets. A repeated clientId returns the first copy. */
    async send(user: AuthUser, threadId: string, input: { text?: string; photo?: string; clientId?: string }) {
      const t = await participant(user, threadId);
      const text = input.photo ? "" : (input.text ?? "").trim();
      if (!text && !input.photo) throw badRequest("Message is empty");
      if (text.length > 2000) throw badRequest("Message is too long");
      if ((await kv.incr(`rl:msg:${user.id}`, SEND_WINDOW)) > SEND_LIMIT) throw tooMany("You're sending messages too fast. Slow down a little.", SEND_WINDOW);
      if (input.photo) await files.claim(user.id, [input.photo]);

      const now = new Date();
      const [row] = await db
        .insert(messages)
        .values({ threadId, senderId: user.id, ...(input.photo ? { kind: "image" as const, attachmentUrl: input.photo } : { kind: "text" as const, body: text }), clientId: input.clientId, flagged: CONTACT.test(text), createdAt: now })
        .onConflictDoNothing({ target: [messages.senderId, messages.clientId] })
        .returning();
      if (!row) {
        // Retried send: return what was stored the first time, without broadcasting again.
        const first = await db.query.messages.findFirst({ where: and(eq(messages.senderId, user.id), eq(messages.clientId, input.clientId!)) });
        if (!first || first.threadId !== threadId) throw badRequest("Duplicate message id");
        return toDTO(first, t);
      }
      await db.update(threads).set(t.side === "customer" ? { lastMessageAt: now, customerReadAt: now } : { lastMessageAt: now, providerReadAt: now }).where(eq(threads.id, threadId));
      const dto = toDTO(row, t);
      realtime.toUsers([t.customerId, t.providerId], "message:new", dto);
      return dto;
    },

    async markRead(user: AuthUser, threadId: string) {
      const t = await participant(user, threadId);
      const at = new Date();
      await db.update(threads).set(t.side === "customer" ? { customerReadAt: at } : { providerReadAt: at }).where(eq(threads.id, threadId));
      realtime.toUsers([t.other], "thread:read", { threadId, by: t.side, at: at.toISOString() });
      return { threadId, at: at.toISOString() };
    },

    /** Typing indicator: not stored, at most one event per thread every 2 seconds. */
    async typing(user: AuthUser, threadId: string) {
      const t = await participant(user, threadId);
      if ((await kv.incr(`rl:typing:${user.id}:${threadId}`, 2)) > 1) return;
      realtime.toUsers([t.other], "typing", { threadId, from: t.side });
    },

    /** Flagged messages for the admin (off-platform payment policy), with who sent them. */
    async flagged(limit = 50) {
      const rows = await db
        .select({ m: messages, t: { customerId: threads.customerId, providerId: threads.providerId }, name: users.name })
        .from(messages)
        .innerJoin(threads, eq(threads.id, messages.threadId))
        .innerJoin(users, eq(users.id, messages.senderId))
        .where(eq(messages.flagged, true))
        .orderBy(desc(messages.createdAt))
        .limit(limit);
      return rows.map(({ m, t, name }) => ({ ...toDTO(m, t), senderName: name, customerId: t.customerId, providerId: t.providerId }));
    },

    /** The admin reads a customer-provider conversation (bookings and disputes), oldest first. */
    async adminHistory(customerId: string, providerId: string, limit = 200) {
      const t = await db.query.threads.findFirst({ where: and(eq(threads.customerId, customerId), eq(threads.providerId, providerId)) });
      if (!t) return [];
      const rows = await db.select().from(messages).where(eq(messages.threadId, t.id)).orderBy(desc(messages.createdAt)).limit(limit);
      return rows.reverse().map((m) => toDTO(m, t));
    },
  };
}
export type ChatService = ReturnType<typeof createChatService>;

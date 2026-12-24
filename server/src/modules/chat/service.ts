import { and, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import type { DB } from "../../db/client.js";
import type { Deps } from "../../deps.js";
import { inspect, SERIOUS, splitPhone, type FlagReason } from "../../lib/contact.js";
import { messages, threads, users } from "../../db/schema.js";
import { badRequest, forbidden, notFound, tooMany } from "../../lib/errors.js";
import { assertTwoPeople, ownProfile, samePerson } from "../../lib/same-person.js";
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
  const { db, kv, realtime, files, push, log } = deps;
  const REASON_TEXT: Record<FlagReason, string> = { phone: "phone number", email: "email", bank: "bank account", pay_outside: "paying outside Alihome", other_app: "moving to another app", link: "link" };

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

  /** Both sides of the thread are one person's accounts. Asked on every message, so the answer is kept for ten minutes. */
  async function ownThread(threadId: string, m: Members) {
    const key = `thread:${threadId}:own`;
    const hit = await kv.get(key);
    if (hit) return hit === "1";
    const own = await samePerson(db, m.customerId, m.providerId);
    await kv.set(key, own ? "1" : "0", 600);
    return own;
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

  /** The reasons to flag a message, including a phone number sent in pieces over the last ten minutes. */
  async function reasonsFor(senderId: string, threadId: string, text: string): Promise<FlagReason[]> {
    const found = inspect(text);
    if (found.length || !/^[\d\s.,+-]{1,14}$/.test(text)) return found;
    const before = await db
      .select({ body: messages.body })
      .from(messages)
      .where(and(eq(messages.threadId, threadId), eq(messages.senderId, senderId), eq(messages.kind, "text"), gt(messages.createdAt, new Date(Date.now() - 600_000))))
      .orderBy(desc(messages.createdAt))
      .limit(10);
    const parts = [text];
    for (const b of before) {
      if (!/^[\d\s.,+-]{1,14}$/.test(b.body ?? "")) break;
      parts.unshift(b.body!);
      if (splitPhone(parts)) return ["phone"];
    }
    return found;
  }

  /** After a message is saved: a push to the other person's devices, and a note to the admins when it is serious. */
  async function afterSend(t: Members & { other: string }, senderId: string, side: "customer" | "provider", threadId: string, reasons: FlagReason[]) {
    const people = await db.select({ id: users.id, name: users.name }).from(users).where(sql`${users.id} in (${t.customerId}, ${t.providerId})`);
    const name = (id: string) => people.find((p) => p.id === id)?.name ?? "Someone";
    // One buzz per conversation every 30 seconds. The text stays out of it: lock screens are public.
    if ((await kv.incr(`rl:push:${t.other}:${threadId}`, 30)) === 1) {
      const href = side === "customer" ? `/provider/messages?with=${t.customerId}` : "/messages";
      push.toUsers([{ userId: t.other, message: { title: name(senderId), body: "Sent you a message on Alihome", href, tag: `chat:${threadId}` } }]);
    }
    const serious = reasons.filter((r) => SERIOUS.includes(r));
    if (serious.length) await service.onSerious(`${name(t.customerId)} and ${name(t.providerId)}`, serious.map((r) => REASON_TEXT[r]).join(", "), threadId);
  }

  const service = {
    /** Set at start-up: tells the admins about a chat that looks like money leaving Alihome. */
    onSerious: (async () => undefined) as (names: string, reasons: string, threadId: string) => Promise<unknown>,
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
      const reasons = v.kind === "text" ? inspect(v.body ?? "") : [];
      const [row] = await exec.insert(messages).values({ threadId: t.id, senderId, kind: v.kind, body: v.body, flagged: reasons.length > 0, flagReasons: reasons, attachmentUrl: v.attachmentUrl, bookingId: v.bookingId, createdAt: at }).returning();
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
      await assertTwoPeople(db, user.id, providerId);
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
      // A conversation opened before this rule existed stays readable, but nobody writes to themselves.
      if (await ownThread(threadId, t)) throw ownProfile();
      if ((await kv.incr(`rl:msg:${user.id}`, SEND_WINDOW)) > SEND_LIMIT) throw tooMany("You're sending messages too fast. Slow down a little.", SEND_WINDOW);
      if (input.photo) await files.claim(user.id, [input.photo]);

      const reasons = text ? await reasonsFor(user.id, threadId, text) : [];
      const now = new Date();
      const [row] = await db
        .insert(messages)
        .values({ threadId, senderId: user.id, ...(input.photo ? { kind: "image" as const, attachmentUrl: input.photo } : { kind: "text" as const, body: text }), clientId: input.clientId, flagged: reasons.length > 0, flagReasons: reasons, createdAt: now })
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
      void afterSend(t, user.id, t.side, threadId, reasons).catch((err) => log.error({ err }, "After-message work failed"));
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

    /**
     * Conversations for the admin's chat monitoring. open: flagged messages nobody has looked at, newest first.
     * all: every conversation. `q` searches the two names. `flags` per person counts their flagged messages everywhere.
     */
    async adminThreads(o: { open: boolean; q?: string; limit?: number }) {
      const like = o.q ? `%${o.q.replace(/[\\%_]/g, "\\$&")}%` : null;
      const rows = await db.execute<{
        id: string; customer_id: string; provider_id: string; customer: string; provider: string; c_avatar: string | null; p_avatar: string | null; c_status: string; p_status: string;
        c_flags: number; p_flags: number; last_at: Date | null; last_body: string | null; last_kind: string | null; total: number; open: number; flagged: number; reasons: string[] | null; bookings: number;
      }>(sql`
        select t.id, t.customer_id, t.provider_id, c.name as customer, p.name as provider, c.avatar_url as c_avatar, p.avatar_url as p_avatar, c.status as c_status, p.status as p_status,
               (select count(*)::int from messages m where m.sender_id = c.id and m.flagged) as c_flags,
               (select count(*)::int from messages m where m.sender_id = p.id and m.flagged) as p_flags,
               t.last_message_at as last_at, lm.body as last_body, lm.kind as last_kind,
               s.total, s.open, s.flagged, s.reasons,
               (select count(*)::int from bookings b where b.customer_id = c.id and b.provider_id = p.id) as bookings
        from threads t
        join users c on c.id = t.customer_id
        join users p on p.id = t.provider_id
        left join lateral (select body, kind from messages m where m.thread_id = t.id order by m.created_at desc limit 1) lm on true
        cross join lateral (
          select count(*)::int as total, (count(*) filter (where m.flagged))::int as flagged, (count(*) filter (where m.flagged and m.reviewed_at is null))::int as open,
                 max(m.created_at) filter (where m.flagged and m.reviewed_at is null) as open_at,
                 (select array_agg(distinct r) from messages x, unnest(case when x.flag_reasons = '{}' then '{contact}' else x.flag_reasons end) r where x.thread_id = t.id and x.flagged ${o.open ? sql`and x.reviewed_at is null` : sql``}) as reasons
          from messages m where m.thread_id = t.id) s
        where s.total > 0 ${o.open ? sql`and s.open > 0` : sql``} ${like ? sql`and (c.name ilike ${like} or p.name ilike ${like})` : sql``}
        order by ${o.open ? sql`s.open_at` : sql`t.last_message_at`} desc nulls last
        limit ${o.limit ?? 100}`);
      return rows.rows.map((r) => ({
        id: r.id,
        customer: { id: r.customer_id, name: r.customer, avatarUrl: r.c_avatar, status: r.c_status, flags: r.c_flags },
        provider: { id: r.provider_id, name: r.provider, avatarUrl: r.p_avatar, status: r.p_status, flags: r.p_flags },
        lastAt: r.last_at ? new Date(r.last_at).toISOString() : null,
        last: r.last_kind === "image" ? "Photo" : r.last_kind === "quote" ? "Official quotation" : (r.last_body ?? ""),
        total: r.total,
        open: r.open,
        flagged: r.flagged,
        reasons: r.reasons ?? [],
        serious: (r.reasons ?? []).some((x) => (SERIOUS as readonly string[]).includes(x)),
        bookings: r.bookings,
      }));
    },

    /** One whole conversation for the admin, oldest first, with why messages were flagged and what was decided. */
    async adminThread(id: string, limit = 500) {
      const t = await db.query.threads.findFirst({ where: eq(threads.id, id) });
      if (!t) throw notFound("Conversation not found");
      const people = await db.select({ id: users.id, name: users.name }).from(users).where(sql`${users.id} in (${t.customerId}, ${t.providerId})`);
      const rows = await db.select().from(messages).where(eq(messages.threadId, id)).orderBy(desc(messages.createdAt)).limit(limit);
      return {
        id: t.id,
        customer: { id: t.customerId, name: people.find((p) => p.id === t.customerId)?.name ?? "" },
        provider: { id: t.providerId, name: people.find((p) => p.id === t.providerId)?.name ?? "" },
        messages: rows.reverse().map((m) => ({ ...toDTO(m, t), ...(m.flagged ? { flag: { reasons: m.flagReasons.length ? m.flagReasons : ["contact"], outcome: m.reviewOutcome, reviewedAt: m.reviewedAt?.toISOString() ?? null } } : {}) })),
      };
    },

    /** Closes the open flags of a conversation (all, or one person's). Returns how many, and who sent them. */
    async reviewFlags(exec: Exec, adminId: string, threadId: string, outcome: "ok" | "warned", senderId?: string) {
      const rows = await exec
        .update(messages)
        .set({ reviewedAt: new Date(), reviewedBy: adminId, reviewOutcome: outcome })
        .where(and(eq(messages.threadId, threadId), eq(messages.flagged, true), isNull(messages.reviewedAt), senderId ? eq(messages.senderId, senderId) : undefined))
        .returning({ id: messages.id });
      return rows.length;
    },
  };
  return service;
}
export type ChatService = ReturnType<typeof createChatService>;

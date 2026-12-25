import { and, desc, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { Deps } from "../../deps.js";
import { notifications, users } from "../../db/schema.js";
import { notFound } from "../../lib/errors.js";
import type { AuthUser } from "../auth/tokens.js";
import type { Exec } from "../chat/service.js";

export type NotificationKind = (typeof notifications.$inferInsert)["kind"];
export type Note = { userId: string; kind: NotificationKind; title: string; body: string; href: string };
/** Same shape as the frontend's Notification, minus `audience` (each account only sees its own). */
export type NotificationDTO = { id: string; kind: NotificationKind; title: string; body: string; href: string; at: string; read: boolean };

const toDTO = (n: typeof notifications.$inferSelect): NotificationDTO => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, href: n.href, at: n.createdAt.toISOString(), read: !!n.readAt });
const clip = (s: string, max: number) => (s.length > max ? s.slice(0, max - 1) + "…" : s);

export function createNotificationService(deps: Deps) {
  const { db, realtime, mail, kv, config, log, push } = deps;
  /** Email copies per person per day, and desk alerts per hour: a busy day, not a flood from the mailbox. */
  const MAILS_PER_DAY = 40;
  const ALERTS_PER_HOUR = 30;

  /** Sends the email copy to people with a verified email who haven't switched it off. Never fails the caller. */
  async function emailCopies(items: { userId: string; dto: NotificationDTO }[]) {
    if (!mail.sendNotice || !items.length) return;
    const people = await db
      .select({ id: users.id, name: users.name, email: users.email, prefs: users.prefs })
      .from(users)
      .where(and(inArray(users.id, [...new Set(items.map((i) => i.userId))]), isNotNull(users.emailVerifiedAt), isNull(users.deletedAt)));
    for (const { userId, dto } of items) {
      const p = people.find((x) => x.id === userId);
      if (!p?.email || p.prefs.email === false || dto.kind === "offer") continue;
      if ((await kv.incr(`rl:mail:${userId}`, 86_400)) > MAILS_PER_DAY) continue;
      await mail.sendNotice(p.email, dto.title, `Hi ${p.name.split(" ")[0]},\n\n${dto.body}\n\nOpen Alihome: ${config.SITE_URL}${dto.href}\n\nYou can switch these emails off in your Alihome account.`);
    }
  }

  return {
    /** Writes notifications in the caller's transaction, so they exist only if the change they describe commits. */
    async insert(exec: Exec, notes: Note[]) {
      if (!notes.length) return [];
      const rows = await exec
        .insert(notifications)
        .values(notes.map((n) => ({ ...n, title: clip(n.title, 120), body: clip(n.body, 300) })))
        .returning();
      return rows.map((r) => ({ userId: r.userId, dto: toDTO(r) }));
    },

    /** After commit: pushes each notification to its owner's open apps. */
    emit(items: { userId: string; dto: NotificationDTO }[]) {
      for (const i of items) realtime.toUsers([i.userId], "notification:new", i.dto);
      push.toUsers(items.map(({ userId, dto }) => ({ userId, message: { title: dto.title, body: dto.body, href: dto.href, tag: dto.id } })));
      void emailCopies(items).catch((err) => log.error({ err }, "Notification email failed"));
    },

    /** Emails every active admin that something is waiting on the desk. Fire and forget. */
    alertAdmins(subject: string, text: string, path: string) {
      void (async () => {
        if ((await kv.incr("rl:admin-alerts", 3600)) > ALERTS_PER_HOUR) return;
        const admins = await db.select({ id: users.id, email: users.email }).from(users).where(and(eq(users.role, "admin"), eq(users.status, "active"), isNotNull(users.emailVerifiedAt)));
        push.toUsers(admins.map((a) => ({ userId: a.id, message: { title: subject, body: clip(text, 160), href: path, tag: `desk:${path}:${subject}` } })));
        for (const a of admins) await mail.sendNotice?.(a.email!, subject, `${text}\n\nOpen the admin desk: ${config.SITE_URL}${path}`);
      })().catch((err) => log.error({ err }, "Admin alert failed"));
    },

    /**
     * A chat the admins should read now, without quoting it. Once a day per conversation and kind:
     * money leaving Alihome, a word spelled to get past the checks, abuse, or someone flagged again after a warning.
     */
    async alertChat(names: string, reasons: string, threadId: string, kind: "money" | "evasion" | "abuse" | "repeat" = "money") {
      if ((await kv.incr(`rl:chat-alert:${threadId}${kind === "money" ? "" : `:${kind}`}`, 86_400)) > 1) return;
      const subject = { money: "A chat needs a look", evasion: "A chat is hiding words from the checks", abuse: "Abuse in a chat", repeat: "Flagged again after a warning" }[kind];
      this.alertAdmins(subject, `${names}: ${reasons}.`, `/admin/chats?id=${threadId}`);
    },

    /**
     * Emails people about chat messages they haven't read for 10 minutes: once per conversation until they read it.
     * Each conversation is claimed before sending, so two servers never both email.
     */
    async nudgeUnread() {
      if (!mail.sendNotice) return 0;
      let sent = 0;
      for (const side of ["customer", "provider"] as const) {
        const other = side === "customer" ? "provider" : "customer";
        const c = (n: string) => sql.raw(`t.${n}`);
        const rows = await db.execute<{ email: string; name: string; prefs: { email?: boolean }; other: string }>(sql`
          update threads t set ${sql.raw(`${side}_nudged_at`)} = now()
          from users u, users o
          where u.id = ${c(`${side}_id`)} and o.id = ${c(`${other}_id`)}
            and ${c("last_message_at")} between now() - interval '2 days' and now() - interval '10 minutes'
            and (${c(`${side}_nudged_at`)} is null or ${c(`${side}_nudged_at`)} < coalesce(${c(`${side}_read_at`)}, 'epoch'))
            and exists (select 1 from messages m where m.thread_id = t.id and m.sender_id = o.id and m.kind in ('text', 'image') and m.created_at > coalesce(${c(`${side}_read_at`)}, 'epoch') and m.created_at < now() - interval '10 minutes')
            and u.email_verified_at is not null and u.status = 'active'
          returning u.email, u.name, u.prefs, o.name as other`);
        for (const r of rows.rows) {
          if (r.prefs.email === false) continue;
          sent++;
          await mail
            .sendNotice(r.email, `New message from ${r.other}`, `Hi ${r.name.split(" ")[0]},\n\n${r.other} sent you a message on Alihome.\n\nRead and reply: ${config.SITE_URL}${side === "provider" ? "/provider/messages" : "/messages"}\n\nYou can switch these emails off in your Alihome account.`)
            .catch((err) => log.error({ err }, "Unread email failed"));
        }
      }
      return sent;
    },

    async list(user: AuthUser, before?: string, limit = 30) {
      const rows = await db
        .select()
        .from(notifications)
        .where(and(eq(notifications.userId, user.id), before ? lt(notifications.createdAt, new Date(before)) : undefined))
        .orderBy(desc(notifications.createdAt))
        .limit(limit);
      const unread = await db.$count(notifications, and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
      const items = rows.map(toDTO);
      return { items, unread, next: items.length === limit ? items.at(-1)!.at : null };
    },

    async read(user: AuthUser, id: string) {
      const r = await db
        .update(notifications)
        .set({ readAt: sql`coalesce(${notifications.readAt}, now())` })
        .where(and(eq(notifications.id, id), eq(notifications.userId, user.id)))
        .returning({ id: notifications.id });
      if (!r.length) throw notFound("Notification not found");
    },

    async readAll(user: AuthUser) {
      await db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
    },
  };
}
export type NotificationService = ReturnType<typeof createNotificationService>;

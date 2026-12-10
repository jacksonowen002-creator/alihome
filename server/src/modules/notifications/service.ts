import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import type { Deps } from "../../deps.js";
import { notifications } from "../../db/schema.js";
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
  const { db, realtime } = deps;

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

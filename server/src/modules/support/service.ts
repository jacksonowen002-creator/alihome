import { and, desc, eq, sql } from "drizzle-orm";
import type { Deps } from "../../deps.js";
import { adminLog, tickets, users, type TicketMessage } from "../../db/schema.js";
import { badRequest, conflict, notFound, tooMany } from "../../lib/errors.js";
import type { AuthUser } from "../auth/tokens.js";
import type { NotificationService } from "../notifications/service.js";

const PER_HOUR = 5;
const MAX_MESSAGES = 60;
type Row = typeof tickets.$inferSelect;
const toDTO = (t: Row) => ({ id: t.id, ref: t.ref, topic: t.topic, messages: t.messages, open: t.open, at: t.createdAt.toISOString(), updatedAt: t.updatedAt.toISOString() });

/** Questions to the Alihome team. Signed-in people follow the answer in the app; visitors get it by email. */
export function createSupportService(deps: Deps, notes: NotificationService) {
  const { db, kv, mail, log } = deps;

  const limit = async (who: string) => {
    if ((await kv.incr(`rl:support:${who}`, 3600)) > PER_HOUR) throw tooMany("You've sent several messages. Our team will reply to those first.", 3600);
  };

  return {
    async create(user: AuthUser | undefined, ip: string, input: { topic: string; message: string; name?: string; email?: string }) {
      await limit(user?.id ?? `ip:${ip}`);
      const u = user && (await db.query.users.findFirst({ where: eq(users.id, user.id), columns: { name: true, email: true } }));
      const name = u?.name ?? input.name;
      const email = u?.email ?? input.email ?? null;
      if (!name) throw badRequest("Enter your name", [{ field: "name", message: "Enter your name" }]);
      if (!user && !email) throw badRequest("Enter your email so we can reply", [{ field: "email", message: "Enter your email so we can reply" }]);
      const [t] = await db
        .insert(tickets)
        .values({ userId: user?.id, name, email, topic: input.topic, messages: [{ from: "user", name, text: input.message, at: new Date().toISOString() }] })
        .returning();
      notes.alertAdmins(`Support ${t!.ref}: ${input.topic}`, `${name} wrote:\n\n${input.message}`, "/admin/support");
      return toDTO(t!);
    },

    async mine(user: AuthUser) {
      return (await db.select().from(tickets).where(eq(tickets.userId, user.id)).orderBy(desc(tickets.updatedAt)).limit(50)).map(toDTO);
    },

    async reply(user: AuthUser, id: string, text: string) {
      const t = await db.query.tickets.findFirst({ where: and(eq(tickets.id, id), eq(tickets.userId, user.id)) });
      if (!t) throw notFound("Message not found");
      if (t.messages.length >= MAX_MESSAGES) throw conflict("This conversation is full. Start a new one.");
      await limit(user.id);
      const msg: TicketMessage = { from: "user", name: t.name, text, at: new Date().toISOString() };
      const [row] = await db.update(tickets).set({ messages: sql`${tickets.messages} || ${JSON.stringify([msg])}::jsonb`, open: true, updatedAt: new Date() }).where(eq(tickets.id, id)).returning();
      notes.alertAdmins(`Support ${t.ref}: new reply`, `${t.name} wrote:\n\n${text}`, "/admin/support");
      return toDTO(row!);
    },

    async adminList(max = 500) {
      const rows = await db.select({ t: tickets, role: users.role }).from(tickets).leftJoin(users, eq(users.id, tickets.userId)).orderBy(desc(tickets.open), desc(tickets.updatedAt)).limit(max);
      return rows.map(({ t, role }) => ({ ...toDTO(t), name: t.name, email: t.email, from: role ?? "visitor" }));
    },

    async adminUpdate(admin: AuthUser, adminName: string, id: string, input: { text?: string; open?: boolean }) {
      const t = await db.query.tickets.findFirst({ where: eq(tickets.id, id) });
      if (!t) throw notFound("Message not found");
      const text = input.text?.trim();
      const who = `${adminName.split(" ")[0]} · Alihome`;
      const msg: TicketMessage | null = text ? { from: "admin", name: who, text, at: new Date().toISOString() } : null;
      const user = t.userId ? await db.query.users.findFirst({ where: eq(users.id, t.userId), columns: { role: true } }) : undefined;
      let sent: Awaited<ReturnType<NotificationService["insert"]>> = [];
      await db.transaction(async (tx) => {
        await tx
          .update(tickets)
          .set({ ...(msg ? { messages: sql`${tickets.messages} || ${JSON.stringify([msg])}::jsonb` } : {}), ...(input.open === undefined ? {} : { open: input.open }), updatedAt: new Date() })
          .where(eq(tickets.id, id));
        if (msg && t.userId) sent = await notes.insert(tx, [{ userId: t.userId, kind: "message", title: `Alihome replied to ${t.ref}`, body: text!, href: user?.role === "provider" ? "/provider/support" : "/support" }]);
        await tx.insert(adminLog).values({ adminId: admin.id, action: "support", target: id, text: `${adminName} ${msg ? "replied to" : input.open ? "reopened" : "closed"} support message ${t.ref}` });
      });
      notes.emit(sent);
      // Visitors have no account to read the answer in.
      if (msg && !t.userId && t.email) void mail.sendNotice?.(t.email, `Re: ${t.topic} (${t.ref})`, `Hi ${t.name.split(" ")[0]},\n\n${text}\n\nThe Alihome team`).catch((err) => log.error({ err }, "Support email failed"));
    },
  };
}
export type SupportService = ReturnType<typeof createSupportService>;

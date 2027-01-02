import { randomBytes } from "node:crypto";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import sharp from "sharp";
import type { Deps } from "../../deps.js";
import { adminLog, appSettings, bankAccounts, complaints, listings, messages, payments, providerApplications, refreshTokens, tickets, users, walletEntries } from "../../db/schema.js";
import { badRequest, conflict, HttpError, notFound } from "../../lib/errors.js";
import { slugify } from "../listings/service.js";
import type { AuthUser } from "../auth/tokens.js";
import type { Exec } from "../chat/service.js";
import { LISTINGS_KEY } from "../catalog/routes.js";
import type { NotificationService } from "../notifications/service.js";

export const SETTINGS_KEY = "catalog:settings";
const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;
const LAGOS_MONTH = sql`date_trunc('month', now() at time zone 'Africa/Lagos')`;

const APPLICATIONS_PER_DAY = 300;
/** Longest side of an ID photo on the desk: small print stays readable. */
const DOC_SIDE = 2000;
const ANNOUNCEMENTS_PER_DAY = 5;

export type SiteSettings = {
  states: { name: string; live: boolean; areas: string[] }[];
  categories: { name: string; icon: string; live: boolean }[];
  banners: { id: string; tag: string; title: string; body: string; cta: string; href: string; image: string; status: "active" | "scheduled" | "paused" }[];
};

export type ApplicationInput = {
  name: string;
  business: string;
  phone: string;
  email: string;
  category: string;
  state: string;
  city: string;
  areas: string[];
  experience: string;
  documents: { nin: string; address: string };
};

/**
 * The admin desk (milestone 5): people, provider applications, withdrawals, site settings and the audit log.
 * Bookings, disputes and reviews are decided through their own services so the same rules apply everywhere.
 * Every change an admin makes is written to the admin log in the same transaction.
 */
export function createAdminService(deps: Deps, notes: NotificationService) {
  const { db, kv, cache, mail, log, config, files, sessions, push } = deps;

  const record = (exec: Exec, admin: AuthUser | null, action: string, target: string | null, text: string) =>
    exec.insert(adminLog).values({ adminId: admin?.id ?? null, action, target, text: text.slice(0, 300) });

  async function adminName(admin: AuthUser) {
    const u = await db.query.users.findFirst({ where: eq(users.id, admin.id), columns: { name: true, status: true } });
    if (!u || u.status !== "active") throw notFound("Admin not found");
    return u.name;
  }

  /** Emails are a courtesy: a failure is logged, never fails the admin's action. */
  const notice = (email: string | null, subject: string, text: string) => {
    if (!email || !mail.sendNotice) return;
    void mail.sendNotice(email, subject, text).catch((err) => log.error({ err }, "Notice email failed"));
  };

  /** Straight from the database (null: nothing saved yet). */
  async function savedSettings() {
    const row = await db.query.appSettings.findFirst({ where: eq(appSettings.key, "site") });
    return (row?.value as SiteSettings | undefined) ?? null;
  }

  return {
    record,
    adminName,

    /** Monthly bookings and money for the last 12 months (Lagos time), plus totals for the dashboard. */
    async overview() {
      const months = await db.execute<{ label: string; start: string; bookings: string; gmv: string }>(sql`
        with m as (select generate_series(${LAGOS_MONTH} - interval '11 months', ${LAGOS_MONTH}, interval '1 month') as start)
        select to_char(m.start, 'Mon') as label, m.start::text as start,
          (select count(*) from bookings b where (b.created_at at time zone 'Africa/Lagos') >= m.start and (b.created_at at time zone 'Africa/Lagos') < m.start + interval '1 month') as bookings,
          (select coalesce(sum(p.amount - coalesce(p.refunded, 0)), 0) from payments p
            where p.status <> 'initialized' and not p.duplicate and p.paid_at is not null
              and (p.paid_at at time zone 'Africa/Lagos') >= m.start and (p.paid_at at time zone 'Africa/Lagos') < m.start + interval '1 month') as gmv
        from m order by m.start`);
      const [[money], [people]] = await Promise.all([
        db
          .select({
            commission: sql<string>`coalesce(sum(${payments.commission}) filter (where ${payments.status} = 'released'), 0)`,
            held: sql<string>`coalesce(sum(${payments.amount}) filter (where ${payments.status} = 'held'), 0)`,
          })
          .from(payments)
          .where(eq(payments.duplicate, false)),
        db
          .select({
            customers: sql<string>`count(*) filter (where ${users.role} = 'customer')`,
            providers: sql<string>`count(*) filter (where ${users.role} = 'provider' and ${users.status} = 'active')`,
          })
          .from(users),
      ]);
      return {
        months: months.rows.map((r) => ({ label: r.label, bookings: Number(r.bookings), gmv: Number(r.gmv) })),
        commission: Number(money?.commission ?? 0),
        held: Number(money?.held ?? 0),
        customers: Number(people?.customers ?? 0),
        activeProviders: Number(people?.providers ?? 0),
      };
    },

    /** Customer accounts with the area of their main address. */
    async customers(limit = 1000) {
      const rows = await db
        .select({
          u: users,
          area: sql<string | null>`(select a.area from addresses a where a.user_id = ${users.id} order by a.is_primary desc, a.created_at desc limit 1)`,
        })
        .from(users)
        .where(and(eq(users.role, "customer"), isNull(users.deletedAt)))
        .orderBy(desc(users.createdAt))
        .limit(limit);
      return rows.map(({ u, area }) => ({ id: u.id, name: u.name, phone: u.phone ?? "", email: u.email ?? "", avatarUrl: u.avatarUrl, status: u.status, area: area ?? "", since: u.createdAt.toISOString() }));
    },

    /** Provider accounts with their services and rating. */
    async providers(limit = 1000) {
      const rows = await db.select().from(users).where(and(eq(users.role, "provider"), isNull(users.deletedAt))).orderBy(desc(users.createdAt)).limit(limit);
      const ls = rows.length ? await db.select().from(listings).where(inArray(listings.providerId, rows.map((r) => r.id))) : [];
      const apps = rows.length ? await db.select({ providerId: providerApplications.providerId, business: providerApplications.business, city: providerApplications.city }).from(providerApplications).where(inArray(providerApplications.providerId, rows.map((r) => r.id))) : [];
      return rows.map((u) => {
        const mine = ls.filter((l) => l.providerId === u.id);
        const reviews = mine.reduce((n, l) => n + l.reviews, 0);
        const rating = reviews ? mine.reduce((n, l) => n + (l.rating / 10) * l.reviews, 0) / reviews : 0;
        const app = apps.find((a) => a.providerId === u.id);
        return {
          id: u.id,
          name: u.name,
          business: app?.business ?? (mine[0] ? `${mine[0].category} services` : "Provider"),
          phone: u.phone ?? "",
          email: u.email ?? "",
          avatarUrl: u.avatarUrl,
          status: u.status,
          city: app?.city ?? "Lagos",
          areas: [...new Set(mine.flatMap((l) => l.areas))],
          rating: Math.round(rating * 10) / 10,
          reviews,
          since: u.createdAt.toISOString(),
          available: u.available,
          services: mine.filter((l) => l.status !== "draft" && l.status !== "deleted").map((l) => ({ slug: l.slug, title: l.title, live: l.live })),
        };
      });
    },

    /** Applications, newest first. Documents are fetched one application at a time (they are large). */
    async applications(limit = 500) {
      const rows = await db.select().from(providerApplications).orderBy(desc(providerApplications.createdAt)).limit(limit);
      return rows.map(({ documents, ...a }) => ({
        id: a.id,
        name: a.name,
        business: a.business,
        phone: a.phone,
        email: a.email,
        category: a.category,
        state: a.state,
        city: a.city,
        areas: a.areas,
        experience: a.experience,
        status: a.status,
        note: a.note,
        providerId: a.providerId,
        submittedAt: a.createdAt.toISOString(),
        reviewedAt: a.reviewedAt?.toISOString() ?? null,
        documents: (["nin", "address"] as const).filter((k) => !!documents[k]),
      }));
    },

    async applicationDocument(id: string, kind: "nin" | "address") {
      const a = await db.query.providerApplications.findFirst({ where: eq(providerApplications.id, id), columns: { documents: true } });
      if (!a) throw notFound("Application not found");
      const [, type, data] = /^data:([^;]+);base64,(.+)$/s.exec(a.documents[kind] ?? "") ?? [];
      if (!type || !data) throw notFound("This document wasn't uploaded");
      const original = Buffer.from(data, "base64");
      if (!type.startsWith("image/")) return { type, body: original };
      try {
        const small = await sharp(original, { limitInputPixels: 50_000_000 }).rotate().resize({ width: DOC_SIDE, height: DOC_SIDE, fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
        if (small.length < original.length) return { type: "image/webp", body: small };
      } catch (err) {
        log.warn({ err, application: id }, "Document photo can't be resized: sending the original");
      }
      return { type, body: original };
    },

    /** Someone applies to become a provider (public form). One open application per phone number. */
    async apply(input: ApplicationInput) {
      // Documents are large: a flood from many addresses can't fill the database.
      if ((await kv.incr(`rl:apply:${new Date().toISOString().slice(0, 10)}`, 86_400)) > APPLICATIONS_PER_DAY) throw new HttpError(503, "busy", "We've had a lot of applications today. Please try again tomorrow.");
      const existing = await db.query.users.findFirst({ where: and(eq(users.phone, input.phone), eq(users.role, "provider")), columns: { id: true } });
      if (existing) throw conflict("This number already has a provider account. Log in instead.");
      const [row] = await db
        .insert(providerApplications)
        .values({ ...input, business: input.business, areas: [...new Set(input.areas)] })
        .onConflictDoNothing()
        .returning({ id: providerApplications.id, createdAt: providerApplications.createdAt });
      if (!row) throw conflict("An application for this number is already waiting for review.");
      await record(db, null, "application", row.id, `New provider application from ${input.name} (${input.business})`);
      log.info({ application: row.id }, "Provider application submitted");
      notes.alertAdmins("New provider application", `${input.name} (${input.business}, ${input.category}) applied to become a provider.`, "/admin/providers");
      return { id: row.id, status: "submitted" as const, submittedAt: row.createdAt.toISOString() };
    },

    /**
     * For the applicant's own "verification" page. The id they were given when they applied is the key: it is
     * random and only they have it. Tells the decision and, when rejected, what to fix; nothing else.
     */
    async applicationStatus(id: string) {
      const [a] = await db.select({ status: providerApplications.status, note: providerApplications.note, reviewedAt: providerApplications.reviewedAt }).from(providerApplications).where(eq(providerApplications.id, id));
      if (!a) throw notFound("Application not found");
      return { status: a.status, note: a.status === "rejected" ? a.note : null, reviewedAt: a.reviewedAt?.toISOString() ?? null };
    },

    /**
     * Approve: creates the provider account (signs in with the application's phone or email) and a draft service
     * in the chosen category and areas. The provider adds photos and their own words and sends it for review: only
     * then do customers see them. Reject: keeps the application with the reason; they can apply again.
     */
    async decideApplication(admin: AuthUser, id: string, approve: boolean, note?: string) {
      const who = await adminName(admin);
      let email: string | null = null;
      let name = "";
      let sent: Awaited<ReturnType<NotificationService["insert"]>> = [];
      await db.transaction(async (tx) => {
        const [a] = await tx.select().from(providerApplications).where(eq(providerApplications.id, id)).for("update");
        if (!a) throw notFound("Application not found");
        if (a.status !== "submitted") throw conflict("This application has already been decided.");
        email = a.email;
        name = a.name;
        const now = new Date();
        if (!approve) {
          if (!note?.trim()) throw badRequest("Tell the applicant what to fix.");
          await tx.update(providerApplications).set({ status: "rejected", note: note.trim(), reviewedBy: admin.id, reviewedAt: now }).where(eq(providerApplications.id, id));
          await record(tx, admin, "application.reject", id, `${who} rejected the application from ${a.name}: ${note.trim()}`);
          return;
        }
        const clash = await tx.query.users.findFirst({ where: and(eq(users.role, "provider"), sql`(${users.phone} = ${a.phone} or (${users.email} = ${a.email} and ${users.emailVerifiedAt} is not null))`), columns: { id: true } });
        if (clash) throw conflict("A provider account with this phone or email already exists.");
        // The email is confirmed on the desk with the documents, so the provider can sign in with it right away.
        const [u] = await tx.insert(users).values({ role: "provider", phone: a.phone, email: a.email, emailVerifiedAt: now, name: a.name }).returning({ id: users.id });
        const slug = `${slugify(`${a.category} ${a.business}`) || "service"}-${randomBytes(3).toString("hex")}`;
        await tx.insert(listings).values({
          slug,
          providerId: u!.id,
          title: `${a.category} services`,
          category: a.category,
          about: `${a.business}. ${a.experience} of experience, serving ${a.areas.join(", ")}. Tell me about the job for an official quote.`,
          areas: a.areas,
          live: false,
          status: "draft",
          updatedAt: now,
        });
        await tx.update(providerApplications).set({ status: "approved", note: note?.trim() || null, providerId: u!.id, reviewedBy: admin.id, reviewedAt: now }).where(eq(providerApplications.id, id));
        sent = await notes.insert(tx, [{ userId: u!.id, kind: "booking", title: "You're verified", body: "One step left: add photos and details to your service and send it for review. Customers see you once it's approved.", href: "/provider/services" }]);
        await record(tx, admin, "application.approve", id, `${who} approved ${a.name} (${a.business}) as a provider`);
      });
      notes.emit(sent);
      if (approve) {
        notice(email, "You're verified on Alihome", `Hi ${name.split(" ")[0]},\n\nYour Alihome provider account is approved. One step is left before customers can find you: log in, open My services, add photos and details of what you offer, and send it for review.\n\nLog in at ${config.SITE_URL}/provider/login with your phone number or this email.`);
      } else {
        notice(email, "Your Alihome application", `Hi ${name.split(" ")[0]},\n\nWe couldn't approve your provider application yet:\n\n${note?.trim()}\n\nYou can apply again once it's fixed.`);
      }
    },

    /**
     * Customers: blocked can't make new requests or payments (existing jobs continue). Providers: suspended are
     * hidden from search, can't sign in, and their sessions end. Active undoes either.
     */
    async setUserStatus(admin: AuthUser, id: string, status: "active" | "blocked" | "suspended", note?: string) {
      const who = await adminName(admin);
      let sent: Awaited<ReturnType<NotificationService["insert"]>> = [];
      const role = await db.transaction(async (tx) => {
        const [u] = await tx.select().from(users).where(eq(users.id, id)).for("update");
        if (!u || u.role === "admin" || u.deletedAt) throw notFound("Account not found");
        if (u.status === status) return u.role;
        await tx.update(users).set({ status, updatedAt: new Date() }).where(eq(users.id, id));
        if (status === "suspended") await tx.update(refreshTokens).set({ revokedAt: new Date() }).where(and(eq(refreshTokens.userId, id), isNull(refreshTokens.revokedAt)));
        if (u.role === "provider")
          sent = await notes.insert(tx, [
            status === "active"
              ? { userId: id, kind: "booking", title: "Your account is active", body: "Customers can send you requests again.", href: "/provider" }
              : { userId: id, kind: "booking", title: "Your account is suspended", body: note?.trim() || "Contact Alihome support to resolve the issue.", href: "/provider/profile" },
          ]);
        const verb = status === "active" ? (u.role === "provider" ? "reactivated" : "unblocked") : status;
        await record(tx, admin, `user.${status}`, id, `${who} ${verb} ${u.role} ${u.name}${note?.trim() ? `: ${note.trim()}` : ""}`);
        return u.role;
      });
      // Their access tokens and open chats stop now, not when they expire.
      if (status === "suspended") await sessions.revoke(db, id);
      notes.emit(sent);
      if (role === "provider") await cache.invalidate(LISTINGS_KEY);
    },

    async withdrawals(limit = 500) {
      const rows = await db
        .select({ w: walletEntries, name: users.name, avatarUrl: users.avatarUrl, bank: bankAccounts })
        .from(walletEntries)
        .innerJoin(users, eq(users.id, walletEntries.providerId))
        .leftJoin(bankAccounts, eq(bankAccounts.id, walletEntries.bankAccountId))
        .where(eq(walletEntries.kind, "withdrawal"))
        .orderBy(desc(walletEntries.createdAt))
        .limit(limit);
      return rows.map(({ w, name, avatarUrl, bank }) => ({
        id: w.id,
        ref: w.ref,
        providerId: w.providerId,
        providerName: name,
        avatarUrl,
        bank: w.title.replace(/^To /, ""),
        // The full account, only while there is a transfer to make.
        ...(w.status === "pending" && bank ? { account: { bank: bank.bankName, number: bank.accountNumber, holder: bank.holder } } : {}),
        amount: -w.amount,
        status: w.status,
        at: w.createdAt.toISOString(),
        decidedAt: w.decidedAt?.toISOString() ?? null,
      }));
    },

    /** Paid: the admin sent the money to the provider's bank. Rejected: the amount goes back to the wallet. */
    async decideWithdrawal(admin: AuthUser, id: string, status: "paid" | "rejected", note?: string) {
      const who = await adminName(admin);
      let sent: Awaited<ReturnType<NotificationService["insert"]>> = [];
      await db.transaction(async (tx) => {
        const [w] = await tx.select().from(walletEntries).where(and(eq(walletEntries.id, id), eq(walletEntries.kind, "withdrawal"))).for("update");
        if (!w) throw notFound("Withdrawal not found");
        if (w.status !== "pending") throw conflict("This withdrawal has already been decided.");
        await tx.update(walletEntries).set({ status, decidedAt: new Date() }).where(eq(walletEntries.id, id));
        const amount = naira(-w.amount);
        sent = await notes.insert(tx, [
          status === "paid"
            ? { userId: w.providerId, kind: "payout", title: "Withdrawal paid", body: `${amount} was sent to ${w.title.replace(/^To /, "")}.`, href: "/provider/payouts" }
            : { userId: w.providerId, kind: "payout", title: "Withdrawal rejected", body: `${amount} is back in your wallet.${note?.trim() ? ` ${note.trim()}` : ""}`, href: "/provider/payouts" },
        ]);
        await record(tx, admin, `withdrawal.${status}`, id, `${who} marked withdrawal ${w.ref} (${amount}) ${status}`);
      });
      notes.emit(sent);
    },

    /** Saved site settings, or null when the desk hasn't saved any yet (the site uses its defaults). */
    getSettings() {
      return cache.wrap(SETTINGS_KEY, 300, savedSettings);
    },
    savedSettings,

    async saveSettings(admin: AuthUser, value: SiteSettings) {
      const who = await adminName(admin);
      await files.claim(null, value.banners.map((b) => b.image).filter((u) => u.startsWith("/v1/files/")));
      await db.transaction(async (tx) => {
        await tx
          .insert(appSettings)
          .values({ key: "site", value, updatedBy: admin.id })
          .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedBy: admin.id, updatedAt: new Date() } });
        await record(tx, admin, "settings", "site", `${who} updated locations, categories or banners`);
      });
      await cache.invalidate(SETTINGS_KEY);
      return value;
    },

    /* ---------- team ---------- */

    async team() {
      const rows = await db.select().from(users).where(and(eq(users.role, "admin"), eq(users.status, "active"))).orderBy(users.createdAt);
      const seen = rows.length
        ? await db.select({ userId: refreshTokens.userId, at: sql<string>`max(${refreshTokens.createdAt})` }).from(refreshTokens).where(inArray(refreshTokens.userId, rows.map((r) => r.id))).groupBy(refreshTokens.userId)
        : [];
      return rows.map((u) => {
        const at = seen.find((x) => x.userId === u.id)?.at;
        return { id: u.id, name: u.name, email: u.email ?? "", since: u.createdAt.toISOString(), lastSeen: at ? new Date(at).toISOString() : null };
      });
    },

    /** Lets someone sign in to the desk with their email, and tells them. */
    async addAdmin(admin: AuthUser, input: { name: string; email: string }) {
      const who = await adminName(admin);
      const cur = await db.query.users.findFirst({ where: and(eq(users.role, "admin"), eq(users.email, input.email)) });
      if (cur?.status === "active") throw conflict("This person is already on the team.");
      await db.transaction(async (tx) => {
        if (cur) await tx.update(users).set({ status: "active", name: input.name, emailVerifiedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, cur.id));
        else await tx.insert(users).values({ role: "admin", email: input.email, emailVerifiedAt: new Date(), name: input.name });
        await record(tx, admin, "team.add", input.email.slice(0, 80), `${who} added ${input.name} to the admin team`);
      });
      notice(input.email, "You can now open the Alihome admin desk", `Hi ${input.name.split(" ")[0]},\n\n${who} added you to the Alihome admin team.\n\nSign in with this email at ${config.SITE_URL}/admin/login`);
      return this.team();
    },

    async removeAdmin(admin: AuthUser, id: string) {
      const who = await adminName(admin);
      // You can't remove yourself, so the desk always keeps at least one person.
      if (id === admin.id) throw conflict("You can't remove yourself. Ask another admin.");
      await db.transaction(async (tx) => {
        const [u] = await tx.update(users).set({ status: "suspended", updatedAt: new Date() }).where(and(eq(users.id, id), eq(users.role, "admin"), eq(users.status, "active"))).returning();
        if (!u) throw notFound("Admin not found");
        await record(tx, admin, "team.remove", id, `${who} removed ${u.name} from the admin team`);
      });
      await sessions.revoke(db, id);
      return this.team();
    },

    /** Puts a message in every customer's or provider's bell. Customers who switched offers off don't get it. */
    async announce(admin: AuthUser, input: { to: "customers" | "providers"; title: string; body: string; href: string }) {
      const who = await adminName(admin);
      if ((await kv.incr(`rl:announce:${new Date().toISOString().slice(0, 10)}`, 86_400)) > ANNOUNCEMENTS_PER_DAY) throw conflict(`Up to ${ANNOUNCEMENTS_PER_DAY} announcements a day.`);
      const to = await db.transaction(async (tx) => {
        const r = await tx.execute<{ user_id: string }>(sql`
          insert into notifications (user_id, kind, title, body, href)
          select id, 'offer', ${input.title}, ${input.body}, ${input.href} from users
          where role = ${input.to === "customers" ? "customer" : "provider"}::user_role and status = 'active' and deleted_at is null
            and (role = 'provider' or coalesce((prefs->>'offers')::boolean, true))
          returning user_id`);
        await record(tx, admin, "announcement", input.to, `${who} sent "${input.title}" to ${r.rowCount ?? 0} ${input.to}`);
        return r.rows.map((x) => x.user_id);
      });
      const tag = `announcement:${Date.now()}`;
      push.toUsers(to.map((userId) => ({ userId, message: { title: input.title, body: input.body, href: input.href, tag } })));
      return { sent: to.length };
    },

    async log(limit = 100) {
      const rows = await db.select({ l: adminLog, name: users.name }).from(adminLog).leftJoin(users, eq(users.id, adminLog.adminId)).orderBy(desc(adminLog.at)).limit(limit);
      return rows.map(({ l, name }) => ({ at: l.at.toISOString(), action: l.action, text: l.text, by: name ?? "System" }));
    },

    /** Open counts for the desk's badges. */
    async counts() {
      const [[a], [w], [c], services, support, flagged] = await Promise.all([
        db.select({ n: sql<string>`count(*)` }).from(providerApplications).where(eq(providerApplications.status, "submitted")),
        db.select({ n: sql<string>`count(*)` }).from(walletEntries).where(and(eq(walletEntries.kind, "withdrawal"), eq(walletEntries.status, "pending"))),
        db.select({ n: sql<string>`count(*)` }).from(complaints).where(inArray(complaints.status, ["open", "investigating"])),
        db.$count(listings, eq(listings.status, "review")),
        db.$count(tickets, eq(tickets.open, true)),
        db.$count(messages, and(eq(messages.flagged, true), isNull(messages.reviewedAt))),
      ]);
      return { applications: Number(a?.n ?? 0), withdrawals: Number(w?.n ?? 0), complaints: Number(c?.n ?? 0), services, support, flagged };
    },
  };
}
export type AdminService = ReturnType<typeof createAdminService>;

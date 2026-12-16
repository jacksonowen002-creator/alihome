import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import { sendNotification } from "web-push";
import type { Config } from "../../config.js";
import type { DB } from "../../db/client.js";
import { pushSubscriptions, users } from "../../db/schema.js";

export type PushTarget = { endpoint: string; p256dh: string; auth: string };
/** What the service worker shows. `tag` replaces an earlier notification about the same thing. */
export type PushMessage = { title: string; body: string; href: string; tag: string };
export interface PushSender {
  publicKey: string;
  /** "gone": the person removed the permission or the browser; the subscription can be deleted. */
  send(to: PushTarget, message: PushMessage): Promise<"ok" | "gone">;
}

/** The browsers' own push services. Anything else is refused, so the API can't be made to call other addresses. */
const HOSTS = [/^fcm\.googleapis\.com$/, /^([\w-]+\.)*push\.services\.mozilla\.com$/, /^([\w-]+\.)*notify\.windows\.com$/, /^([\w-]+\.)*push\.apple\.com$/];
export function isPushEndpoint(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.port && !u.username && !u.password && HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

export function createWebPush(config: Config): PushSender | null {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = config;
  if (!publicKey || !privateKey) return null;
  // Who runs the site, for the push services; they accept only https or mailto (a local site is http).
  const subject = config.SITE_URL.startsWith("https://") ? config.SITE_URL : "https://www.alihome.ng";
  return {
    publicKey,
    async send(to, message) {
      try {
        await sendNotification({ endpoint: to.endpoint, keys: { p256dh: to.p256dh, auth: to.auth } }, JSON.stringify(message), {
          vapidDetails: { subject, publicKey, privateKey },
          TTL: 86_400,
          urgency: "high",
          timeout: 10_000,
        });
        return "ok";
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) return "gone";
        throw err;
      }
    },
  };
}

const MAX_DEVICES = 10;

export function createPushService({ db, log }: { db: DB; log: FastifyBaseLogger }, sender: PushSender | null) {
  return {
    publicKey: sender?.publicKey ?? null,

    /** This device now gets this person's notifications (and no longer the ones of whoever used it before). */
    async subscribe(userId: string, t: PushTarget) {
      await db.insert(pushSubscriptions).values({ userId, ...t }).onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId, p256dh: t.p256dh, auth: t.auth, createdAt: new Date() } });
      const mine = await db.select({ id: pushSubscriptions.id }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId)).orderBy(pushSubscriptions.createdAt);
      if (mine.length > MAX_DEVICES) await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, mine.slice(0, mine.length - MAX_DEVICES).map((r) => r.id)));
    },

    async unsubscribe(userId: string, endpoint: string) {
      await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, userId)));
    },

    /** Sends to every device of these people. Fire and forget: a push never fails or slows the change behind it. */
    toUsers(items: { userId: string; message: PushMessage }[]) {
      if (!sender || !items.length) return;
      void (async () => {
        const rows = await db
          .select({ s: pushSubscriptions })
          .from(pushSubscriptions)
          .innerJoin(users, eq(users.id, pushSubscriptions.userId))
          .where(and(inArray(pushSubscriptions.userId, [...new Set(items.map((i) => i.userId))]), ne(users.status, "suspended"), isNull(users.deletedAt)));
        const jobs = items.flatMap(({ userId, message }) => rows.filter((r) => r.s.userId === userId).map(({ s }) => ({ s, message })));
        // An announcement can reach everyone: a few at a time.
        for (let i = 0; i < jobs.length; i += 20) {
          await Promise.all(
            jobs.slice(i, i + 20).map(async ({ s, message }) => {
              try {
                if ((await sender.send(s, message)) === "gone") await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
              } catch (err) {
                log.warn({ status: (err as { statusCode?: number }).statusCode, message: (err as Error).message }, "Push not delivered");
              }
            }),
          );
        }
      })().catch((err) => log.error({ err }, "Push failed"));
    },
  };
}
export type PushService = ReturnType<typeof createPushService>;

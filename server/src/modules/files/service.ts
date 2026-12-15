import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { and, eq, inArray, isNull, lt } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import sharp from "sharp";
import type { Config } from "../../config.js";
import type { DB } from "../../db/client.js";
import { uploads } from "../../db/schema.js";
import { badRequest, HttpError, notFound, tooMany } from "../../lib/errors.js";
import type { KV } from "../../lib/kv.js";

/** One photo as sent by the browser (which already shrinks them). */
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const PER_HOUR = 60;
const PER_DAY = 200;
const MAX_SIDE = 1600;
const NAME = /^[0-9a-f]{40}\.webp$/;
const PREFIX = "/v1/files/";
const UNUSED_HOURS = 24;

sharp.cache(false);

/**
 * Photos on the server's own disk (UPLOAD_DIR, a Docker volume). Every upload is decoded and re-encoded as WebP, so
 * the stored file is always a plain picture: no location data, no scripts, no disguised file types. Names are
 * 160 random bits, so a photo can only be opened by someone who was given its link.
 */
export function createFileService({ db, kv, config, log }: { db: DB; kv: KV; config: Config; log: FastifyBaseLogger }) {
  const dir = resolve(config.UPLOAD_DIR);
  const ready = mkdir(dir, { recursive: true });
  ready.catch((err) => log.error({ err, dir }, "UPLOAD_DIR can't be created: photo uploads will fail"));
  let working = 0;

  return {
    async save(ownerId: string, input: Buffer) {
      if (!input.length) throw badRequest("Choose a photo");
      if ((await kv.incr(`rl:upload:h:${ownerId}`, 3600)) > PER_HOUR || (await kv.incr(`rl:upload:d:${ownerId}`, 86_400)) > PER_DAY) throw tooMany("You've added a lot of photos. Try again in an hour.", 3600);
      // Decoding is the expensive part: a burst waits its turn at the client instead of taking the server down.
      if (working >= 4) throw new HttpError(503, "busy", "Photos are busy right now. Try again in a moment.");
      working++;
      let out: Buffer;
      try {
        const img = sharp(input, { limitInputPixels: 50_000_000, failOn: "error", animated: false });
        const { format } = await img.metadata();
        if (!format || !["jpeg", "png", "webp"].includes(format)) throw new Error("format");
        out = await img.rotate().resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
      } catch {
        throw badRequest("That file isn't a photo we can read. Use JPG, PNG or WebP.");
      } finally {
        working--;
      }
      await ready;
      const name = `${randomBytes(20).toString("hex")}.webp`;
      // Written aside and renamed, so a half-written photo is never served.
      await writeFile(join(dir, `${name}.tmp`), out);
      await rename(join(dir, `${name}.tmp`), join(dir, name));
      await db.insert(uploads).values({ name, ownerId, bytes: out.length });
      return { url: PREFIX + name };
    },

    /**
     * Accepts photo links for something being saved: only the person's own uploads (or ones already on the thing,
     * `keep`). Marks them used, so the clean-up leaves them. ownerId null: the admin desk, any upload.
     */
    async claim(ownerId: string | null, urls: string[], keep: string[] = []) {
      const fresh = [...new Set(urls)].filter((u) => !keep.includes(u));
      const base = config.UPLOAD_PUBLIC_BASE;
      const own = fresh.filter((u) => !(base && u.startsWith(base.endsWith("/") ? base : `${base}/`)));
      if (!own.length) return;
      const names = own.map((u) => (u.startsWith(PREFIX) ? u.slice(PREFIX.length) : ""));
      const bad = () => badRequest("Upload photos with Alihome first");
      if (names.some((n) => !NAME.test(n))) throw bad();
      const rows = await db
        .update(uploads)
        .set({ usedAt: new Date() })
        .where(and(inArray(uploads.name, names), ownerId ? eq(uploads.ownerId, ownerId) : undefined))
        .returning({ name: uploads.name });
      if (rows.length !== names.length) throw bad();
    },

    async open(name: string) {
      if (!NAME.test(name)) throw notFound("Photo not found");
      const path = join(dir, name);
      const s = await stat(path).catch(() => null);
      if (!s) throw notFound("Photo not found");
      return { stream: createReadStream(path), size: s.size };
    },

    /** Deletes photos uploaded a day ago that nothing used (a form that was never sent). */
    async sweep(now = new Date()) {
      const rows = await db
        .delete(uploads)
        .where(and(isNull(uploads.usedAt), lt(uploads.createdAt, new Date(now.getTime() - UNUSED_HOURS * 3_600_000))))
        .returning({ name: uploads.name });
      await Promise.all(rows.map((r) => unlink(join(dir, r.name)).catch(() => undefined)));
      return rows.length;
    },
  };
}
export type FileService = ReturnType<typeof createFileService>;

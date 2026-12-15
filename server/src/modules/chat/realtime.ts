import type { Server as HttpServer } from "node:http";
import { createAdapter } from "@socket.io/redis-adapter";
import type { Redis } from "ioredis";
import { Server } from "socket.io";
import { z } from "zod";
import type { Deps } from "../../deps.js";
import { HttpError } from "../../lib/errors.js";
import type { AuthUser } from "../auth/tokens.js";
import { sendBody } from "./routes.js";
import type { ChatService } from "./service.js";

type Ack = (res: { ok: true; data?: unknown } | { ok: false; error: { code: string; message: string } }) => void;
const threadOnly = z.object({ threadId: z.string().uuid() });
/** Every event, of any kind, from one socket: 30 per 10 seconds. Beyond that the socket is disconnected. */
const EVENT_LIMIT = 30;

/**
 * Socket.IO server for chat. Each signed-in user joins the room `u:<userId>`; the chat service pushes
 * to those rooms, so a message reaches every device of both people. With Redis, events cross API instances.
 */
export function attachRealtime(server: HttpServer, deps: Deps, chat: ChatService, redis?: Redis) {
  const { config, tokens, log, kv } = deps;
  const io = new Server(server, {
    path: "/realtime",
    // Also answers /realtime?EIO=… (no slash): the site proxies this path and Next.js strips trailing slashes.
    addTrailingSlash: false,
    cors: { origin: config.corsOrigins, credentials: false },
    // Small frames only: chat text is capped at 2,000 characters and photos go to storage, not the socket.
    maxHttpBufferSize: 16 * 1024,
    pingInterval: 25_000,
    pingTimeout: 20_000,
    connectionStateRecovery: { maxDisconnectionDuration: 2 * 60_000 },
  });
  if (redis) io.adapter(createAdapter(redis, redis.duplicate()));

  io.use(async (socket, next) => {
    try {
      const token = (socket.handshake.auth as { token?: unknown })?.token;
      if (typeof token !== "string") throw new Error("no token");
      const user = await tokens.verify(token);
      if (await deps.sessions.revoked(user)) throw new Error("revoked");
      socket.data.user = user;
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const user = socket.data.user as AuthUser;
    if (user.role === "admin") return void socket.disconnect(true);
    void socket.join(`u:${user.id}`);
    // The access token is short-lived: when it expires the client reconnects with a fresh one.
    const expiry = setTimeout(() => {
      socket.emit("auth:expired");
      socket.disconnect(true);
    }, Math.max(0, user.exp * 1000 - Date.now()));
    socket.on("disconnect", () => clearTimeout(expiry));

    const handle = (event: string, fn: (payload: unknown) => Promise<unknown>) =>
      socket.on(event, async (payload: unknown, ack?: Ack) => {
        const reply = typeof ack === "function" ? ack : () => undefined;
        try {
          if ((await kv.incr(`rl:sock:${socket.id}`, 10)) > EVENT_LIMIT) {
            log.warn({ userId: user.id }, "Socket event flood; disconnecting");
            reply({ ok: false, error: { code: "rate_limited", message: "Too many events" } });
            return void socket.disconnect(true);
          }
          reply({ ok: true, data: await fn(payload) });
        } catch (e) {
          const err = e instanceof HttpError ? e : null;
          if (!err) log.error({ err: e, event }, "Socket handler failed");
          reply({ ok: false, error: { code: err?.code ?? "internal", message: err?.message ?? "Something went wrong" } });
        }
      });

    const parse = <T>(schema: z.ZodType<T>, p: unknown) => {
      const r = schema.safeParse(p);
      if (!r.success) throw new HttpError(400, "bad_request", "Invalid payload");
      return r.data;
    };

    handle("message:send", async (p) => {
      const { threadId, ...body } = parse(threadOnly.extend(sendBody.shape), p);
      return chat.send(user, threadId, body);
    });
    handle("typing", async (p) => chat.typing(user, parse(threadOnly, p).threadId));
    handle("thread:read", async (p) => chat.markRead(user, parse(threadOnly, p).threadId));
  });

  deps.sessions.disconnect = (id) => void io.in(`u:${id}`).disconnectSockets(true);
  deps.realtime.toUsers = (ids, event, data) => {
    io.to([...new Set(ids)].map((i) => `u:${i}`)).emit(event, data);
  };
  return io;
}

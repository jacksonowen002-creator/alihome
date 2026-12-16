import type { FastifyBaseLogger } from "fastify";
import type { Config } from "./config.js";
import type { DB } from "./db/client.js";
import type { Cache } from "./lib/cache.js";
import type { KV } from "./lib/kv.js";
import type { Sessions } from "./lib/sessions.js";
import type { FileService } from "./modules/files/service.js";
import type { MailSender } from "./modules/auth/mail.js";
import type { PushService } from "./modules/push/service.js";
import type { SmsSender } from "./modules/auth/sms.js";
import type { TokenService } from "./modules/auth/tokens.js";

/** Pushes events to signed-in users' sockets. A no-op until the realtime server is attached. */
export interface Realtime {
  toUsers(userIds: string[], event: string, data: unknown): void;
}

/** Everything a module needs, passed explicitly so tests can swap any part. */
export type Deps = {
  config: Config;
  db: DB;
  kv: KV;
  cache: Cache;
  sms: SmsSender;
  mail: MailSender;
  tokens: TokenService;
  realtime: Realtime;
  sessions: Sessions;
  push: PushService;
  files: FileService;
  log: FastifyBaseLogger;
};

import { and, eq, isNull } from "drizzle-orm";
import type { Config } from "../config.js";
import type { DB } from "../db/client.js";
import { pushSubscriptions, refreshTokens } from "../db/schema.js";
import type { AuthUser } from "../modules/auth/tokens.js";
import type { KV } from "./kv.js";

/**
 * Ends sessions at once. Access tokens are checked without the database and live 15 minutes, so suspending
 * someone also leaves a mark here that rejects every token issued before it.
 */
export class Sessions {
  /** Set by the realtime server: drops the person's open sockets. */
  disconnect: (userId: string) => void = () => undefined;
  constructor(
    private kv: KV,
    private config: Config,
  ) {}

  async revoke(db: DB, userId: string) {
    await db.update(refreshTokens).set({ revokedAt: new Date() }).where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
    // Their devices stop getting notifications too.
    await db.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
    await this.kv.set(`revoked:${userId}`, String(Math.floor(Date.now() / 1000)), this.config.ACCESS_TOKEN_TTL_SECONDS + 60);
    this.disconnect(userId);
  }

  async revoked(user: AuthUser) {
    const at = await this.kv.get(`revoked:${user.id}`);
    return at !== null && user.exp - this.config.ACCESS_TOKEN_TTL_SECONDS <= Number(at);
  }
}

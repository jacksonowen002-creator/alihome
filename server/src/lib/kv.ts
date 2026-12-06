import { Redis } from "ioredis";

/**
 * Small key-value store used for caching and counters (rate limits, OTP throttling).
 * Redis in production so every API instance shares it; an in-memory map in development and tests.
 */
export interface KV {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  del(...keys: string[]): Promise<void>;
  /** Increments a counter and returns the new value. The TTL starts with the first increment. */
  incr(key: string, ttlSeconds: number): Promise<number>;
  close(): Promise<void>;
}

export class MemoryKV implements KV {
  private data = new Map<string, { v: string; exp: number }>();
  private sweep = setInterval(() => {
    const now = Date.now();
    for (const [k, e] of this.data) if (e.exp <= now) this.data.delete(k);
  }, 60_000).unref();

  private live(key: string) {
    const e = this.data.get(key);
    if (!e) return undefined;
    if (e.exp <= Date.now()) {
      this.data.delete(key);
      return undefined;
    }
    return e;
  }
  async get(key: string) {
    return this.live(key)?.v ?? null;
  }
  async set(key: string, value: string, ttlSeconds: number) {
    this.data.set(key, { v: value, exp: Date.now() + ttlSeconds * 1000 });
  }
  async del(...keys: string[]) {
    for (const k of keys) this.data.delete(k);
  }
  async incr(key: string, ttlSeconds: number) {
    const e = this.live(key);
    const n = (e ? Number(e.v) : 0) + 1;
    this.data.set(key, { v: String(n), exp: e?.exp ?? Date.now() + ttlSeconds * 1000 });
    return n;
  }
  async close() {
    clearInterval(this.sweep);
    this.data.clear();
  }
}

export class RedisKV implements KV {
  constructor(readonly redis: Redis) {}
  async get(key: string) {
    return this.redis.get(key);
  }
  async set(key: string, value: string, ttlSeconds: number) {
    await this.redis.set(key, value, "EX", ttlSeconds);
  }
  async del(...keys: string[]) {
    if (keys.length) await this.redis.del(...keys);
  }
  async incr(key: string, ttlSeconds: number) {
    const [[, n]] = (await this.redis.multi().incr(key).expire(key, ttlSeconds, "NX").exec()) as [[null, number]];
    return n;
  }
  async close() {
    await this.redis.quit();
  }
}

export function createRedis(url: string) {
  return new Redis(url, { maxRetriesPerRequest: 2, enableAutoPipelining: true, lazyConnect: false });
}

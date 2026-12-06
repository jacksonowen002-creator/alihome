import type { KV } from "./kv.js";

/**
 * Read-through cache on top of the KV store. Keys are namespaced and versioned, so a deploy that
 * changes a response shape can bump the version instead of flushing Redis.
 */
export class Cache {
  constructor(private kv: KV, private prefix = "cache:v1:") {}

  async wrap<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
    const k = this.prefix + key;
    const hit = await this.kv.get(k);
    if (hit !== null) return JSON.parse(hit) as T;
    const value = await load();
    await this.kv.set(k, JSON.stringify(value), ttlSeconds);
    return value;
  }

  async invalidate(...keys: string[]) {
    await this.kv.del(...keys.map((k) => this.prefix + k));
  }
}

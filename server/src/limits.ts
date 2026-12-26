import type Redis from 'ioredis';
import { log } from './log';

/**
 * Sliding window rate limits. Kept in memory, or in Redis when several servers share the load.
 * If Redis stops answering, the local window takes over: a limit is never simply skipped.
 */
export interface Verdict { ok: boolean; retryAfter: number }

export class RateLimiter {
  private hits = new Map<string, number[]>();
  private lastSweep = Date.now();
  constructor(private redis: Redis | null = null, private now: () => number = Date.now) {}

  async hit(key: string, limit: number, windowMs: number): Promise<Verdict> {
    if (this.redis?.status === 'ready') {
      try {
        const id = `${this.now()}-${Math.random()}`;
        const wait = Number(await this.redis.eval(SCRIPT, 1, `rl:${key}`, this.now(), windowMs, limit, id));
        return { ok: wait < 0, retryAfter: Math.max(1, Math.ceil(wait / 1000)) };
      } catch (err) {
        log.warn('limits', 'Redis did not answer, counting locally', err);
      }
    }
    return this.hitLocal(key, limit, windowMs);
  }

  /** Forget a key, for limits that only count failures. */
  async clear(key: string) {
    this.hits.delete(key);
    if (this.redis?.status === 'ready') await this.redis.del(`rl:${key}`).catch(() => undefined);
  }

  hitLocal(key: string, limit: number, windowMs: number): Verdict {
    const now = this.now();
    this.sweep(now);
    const recent = (this.hits.get(key) ?? []).filter((t) => t > now - windowMs);
    const ok = recent.length < limit;
    if (ok) recent.push(now);
    this.hits.set(key, recent);
    return { ok, retryAfter: ok ? 0 : Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000)) };
  }

  /** The longest window in use is an hour, so anything older is dead weight. */
  private sweep(now: number) {
    if (now - this.lastSweep < 60_000) return;
    this.lastSweep = now;
    for (const [key, times] of this.hits) if (times[times.length - 1] < now - 3_600_000 || !times.length) this.hits.delete(key);
  }
}

/** Atomic in Redis: drop old hits, then either count this one (returns -1) or say how long to wait. */
const SCRIPT = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1] - ARGV[2])
if redis.call('ZCARD', KEYS[1]) < tonumber(ARGV[3]) then
  redis.call('ZADD', KEYS[1], ARGV[1], ARGV[4])
  redis.call('PEXPIRE', KEYS[1], ARGV[2])
  return -1
end
local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
return math.max(0, oldest[2] + ARGV[2] - ARGV[1])`;

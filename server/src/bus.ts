import Redis from 'ioredis';
import type { Delivery, ServerMessage } from './types';
import type { SavedPrediction } from './store/feed-store';
import type { Forced } from './engine/generator';
import { log } from './log';

/** What servers tell each other. With one server nothing needs to be told, so the memory bus is silent. */
export type BusEvent =
  | { kind: 'ball'; d: Delivery }
  | { kind: 'message'; message: Exclude<ServerMessage, { type: 'ball' }> }
  | { kind: 'prediction'; prediction: SavedPrediction }
  | { kind: 'presence'; lastSeen: number; viewers: number }
  | { kind: 'cheer'; GOL: number; KON: number }
  | { kind: 'please_flush'; id: string }
  | { kind: 'please_bowl'; id: string; forced?: Forced }
  | { kind: 'done'; id: string; d?: Delivery };

export interface Bus {
  readonly name: 'memory' | 'redis';
  readonly redis: Redis | null;
  publish(event: BusEvent): void;
  listen(handler: (event: BusEvent, from: string) => void): Promise<void>;
  close(): Promise<void>;
}

export class MemoryBus implements Bus {
  readonly name = 'memory' as const;
  readonly redis = null;
  publish() { /* there is nobody else */ }
  async listen() { /* nothing will arrive */ }
  async close() { /* nothing to close */ }
}

/**
 * Local fans are always served directly, never through Redis, so losing Redis only means the
 * other servers fall behind; they catch up from Postgres when it returns.
 */
export class RedisBus implements Bus {
  readonly name = 'redis' as const;
  readonly redis: Redis;
  private sub: Redis;
  private channel: string;

  constructor(url: string, matchId: string, private me: string) {
    this.channel = `krikbuzz:${matchId}`;
    const retryStrategy = (times: number) => Math.min(5000, times * 200);
    this.redis = new Redis(url, { retryStrategy, maxRetriesPerRequest: 1, enableOfflineQueue: false, connectTimeout: 5000, commandTimeout: 2000 });
    this.sub = new Redis(url, { retryStrategy, maxRetriesPerRequest: null, connectTimeout: 5000 });
    let warned = 0;
    for (const client of [this.redis, this.sub]) {
      client.on('error', (err) => {
        if (Date.now() - warned > 60_000) { warned = Date.now(); log.warn('bus', 'Redis connection problem', err); }
      });
    }
  }

  publish(event: BusEvent) {
    if (this.redis.status !== 'ready') return;
    this.redis.publish(this.channel, JSON.stringify({ from: this.me, event })).catch((err) => log.warn('bus', 'publish failed', err));
  }

  async listen(handler: (event: BusEvent, from: string) => void) {
    this.sub.on('message', (_channel, raw) => {
      try {
        const { from, event } = JSON.parse(raw) as { from: string; event: BusEvent };
        if (from !== this.me) handler(event, from);
      } catch (err) {
        log.warn('bus', 'could not handle a message', err);
      }
    });
    // ioredis subscribes again by itself after a reconnect. Do not wait for ever if Redis is down.
    const subscribed = this.sub.subscribe(this.channel).then(() => undefined, (err) => log.warn('bus', 'subscribe failed', err));
    await Promise.race([subscribed, new Promise((r) => setTimeout(r, 5000))]);
  }

  async close() {
    this.redis.disconnect();
    this.sub.disconnect();
  }
}

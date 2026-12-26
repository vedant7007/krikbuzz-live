import webpush, { type PushSubscription } from 'web-push';
import type { Delivery } from './types';
import type { Db } from './store/db';
import type { BallFacts } from './ai/describe';
import { config } from './config';
import { log } from './log';

/**
 * Wicket alerts. The match never ends, so an alert would arrive every minute for ever; each
 * subscription therefore stays active for three hours after the fan last visited with it.
 */
const ACTIVE_MS = 3 * 3_600_000;
const MAX_SUBSCRIPTIONS = 500;
/** Only real push services. Otherwise a "subscription" could point this server at any address. */
const SERVICES = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];

export function isPushService(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && !u.username && SERVICES.some((s) => s.test(u.hostname));
  } catch { return false; }
}

export class Push {
  private subs = new Map<string, { subscription: PushSubscription; at: number }>();
  private keys: { publicKey: string; privateKey: string } | null = null;
  constructor(private db: Db) {}

  get key() { return this.keys?.publicKey ?? null; }

  /** The key pair is made once and shared by every server through the database. */
  async load() {
    await this.db.query(`INSERT INTO settings (key, value) VALUES ('vapid', $1) ON CONFLICT DO NOTHING`, [JSON.stringify(webpush.generateVAPIDKeys())]);
    const [row] = await this.db.query<{ value: { publicKey: string; privateKey: string } }>(`SELECT value FROM settings WHERE key = 'vapid'`);
    this.keys = row.value;
    await this.refresh();
  }

  /** Picks up subscriptions made through another server. */
  async refresh() {
    const rows = await this.db.query<{ subscription: PushSubscription; refreshed_at: Date }>('SELECT subscription, refreshed_at FROM push_subscriptions ORDER BY refreshed_at DESC LIMIT $1', [MAX_SUBSCRIPTIONS]);
    this.subs = new Map(rows.map((r) => [r.subscription.endpoint, { subscription: r.subscription, at: r.refreshed_at.getTime() }]));
  }

  /** False when the list is full. */
  async add(subscription: PushSubscription): Promise<boolean> {
    if (!this.subs.has(subscription.endpoint) && this.subs.size >= MAX_SUBSCRIPTIONS) {
      const stale = [...this.subs].find(([, s]) => Date.now() - s.at > ACTIVE_MS);
      if (!stale) return false;
      await this.remove(stale[0]);
    }
    await this.db.query(`INSERT INTO push_subscriptions (endpoint, subscription) VALUES ($1, $2)
      ON CONFLICT (endpoint) DO UPDATE SET subscription = EXCLUDED.subscription, refreshed_at = now()`, [subscription.endpoint, JSON.stringify(subscription)]);
    this.subs.set(subscription.endpoint, { subscription, at: Date.now() });
    return true;
  }

  async remove(endpoint: string) {
    this.subs.delete(endpoint);
    await this.db.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [endpoint]);
  }

  wicket(_d: Delivery, k: BallFacts) {
    const w = k.wicket!;
    const body = `${k.team} ${k.score} after ${k.over} overs. Bowler: ${k.bowler}.`;
    for (const s of this.subs.values()) {
      if (Date.now() - s.at < ACTIVE_MS) void this.send(s.subscription, { title: `Wicket! ${w.batter} ${w.how} for ${w.runs}`, body, tag: 'wicket', url: '/match' });
    }
  }

  /** True once the push service has accepted it. Null if this endpoint never subscribed. */
  async test(endpoint: string): Promise<boolean | null> {
    const s = this.subs.get(endpoint);
    if (!s) return null;
    return this.send(s.subscription, { title: 'Wicket alerts are on', body: 'You will hear from us the moment a wicket falls.', tag: 'wicket', url: '/match' });
  }

  private async send(subscription: PushSubscription, payload: object): Promise<boolean> {
    if (!this.keys) return false;
    try {
      await webpush.sendNotification(subscription, JSON.stringify(payload), {
        TTL: 60, topic: 'wicket', urgency: 'high', timeout: 8000,
        vapidDetails: { subject: config.externalUrl ?? 'https://krikbuzz.test', ...this.keys },
      });
      return true;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) void this.remove(subscription.endpoint).catch(() => undefined);
      else log.warn('push', `not delivered (${status ?? 'no answer'})`);
      return false;
    }
  }
}

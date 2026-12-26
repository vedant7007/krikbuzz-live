import { Client } from 'pg';
import { config } from './config';
import { connectionOptions, within } from './store/db';
import { log } from './log';

/**
 * With several servers, exactly one plays the match: whoever holds an advisory lock in
 * Postgres. The lock belongs to a connection, so if that server dies the lock is freed and
 * another server picks it up at its next try. Not used at all with a single server.
 */
const LOCK = 724002;
const EVERY_MS = 3000;

export class Leadership {
  private client: Client | null = null;
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;
  held = false;

  constructor(private onGain: () => Promise<void>, private onLose: () => Promise<unknown>) {}

  async start() { await this.check(); }

  private async check() {
    try {
      await this.checkOnce();
    } catch (err) {
      // The database is away: nobody can take the lock from us either, so whoever leads keeps playing.
      log.warn('cluster', 'could not check the lock', err);
      this.drop();
    }
    if (!this.stopped) this.timer = setTimeout(() => void this.check(), EVERY_MS);
  }

  private async checkOnce() {
    if (!this.client) {
      const client = new Client({ ...connectionOptions(config.databaseUrl), keepAlive: true, connectionTimeoutMillis: 5000, query_timeout: 5000 });
      client.on('error', () => this.drop());
      client.on('end', () => { if (this.client === client) this.client = null; });
      await client.connect();
      this.client = client;
      const got = (await client.query<{ ok: boolean }>('SELECT pg_try_advisory_lock($1) AS ok', [LOCK])).rows[0].ok;
      await this.change(got);
    } else if (this.held) {
      await this.client.query('SELECT 1');
    } else {
      await this.change((await this.client.query<{ ok: boolean }>('SELECT pg_try_advisory_lock($1) AS ok', [LOCK])).rows[0].ok);
    }
  }

  private async change(held: boolean) {
    if (held === this.held) return;
    this.held = held;
    log.info('cluster', held ? 'this server now plays the match' : 'another server plays the match, following it');
    await (held ? this.onGain() : this.onLose());
  }

  private drop() {
    const c = this.client;
    this.client = null;
    c?.end().catch(() => undefined);
  }

  /** Closing the connection frees the lock for the next server. */
  async stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    if (this.client) await within(2000, this.client.end().catch(() => undefined));
  }
}

import { Pool, type PoolConfig, type QueryResultRow } from 'pg';
import { config } from '../config';
import { log } from '../log';

/** Local databases have no TLS. Everything else must present a valid certificate. */
export function connectionOptions(url: string): PoolConfig {
  const u = new URL(url);
  const local = ['localhost', '127.0.0.1', 'postgres', '[::1]'].includes(u.hostname);
  u.searchParams.delete('sslmode'); // the ssl option below decides, not the URL
  u.searchParams.delete('channel_binding');
  return { connectionString: u.toString(), ssl: local ? false : { rejectUnauthorized: true } };
}

export function createDb(url = config.databaseUrl) {
  const pool = new Pool({
    ...connectionOptions(url),
    max: 5,
    idleTimeoutMillis: 30_000,       // let go of connections so the database can go to sleep
    connectionTimeoutMillis: 8_000,
    statement_timeout: 15_000,
    query_timeout: 15_000,
    keepAlive: true,
  });
  pool.on('error', (err) => log.warn('db', 'idle connection dropped', err));
  return {
    pool,
    query: async <T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> => (await pool.query<T>(sql, params)).rows,
    close: () => pool.end(),
  };
}
export type Db = ReturnType<typeof createDb>;

/** True for "the database could not be reached", as opposed to "the database said no" (which has a 5 character SQLSTATE). */
export function isOutage(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  return !code || !/^[0-9A-Z]{5}$/.test(code) || /^(08|53|57|XX)/.test(code);
}

/** Resolves to null if the work is not done in time. The work itself carries on. */
export function within<T>(ms: number, work: Promise<T>): Promise<T | null> {
  let timer: NodeJS.Timeout;
  return Promise.race([work, new Promise<null>((r) => { timer = setTimeout(() => r(null), ms); })]).finally(() => clearTimeout(timer));
}

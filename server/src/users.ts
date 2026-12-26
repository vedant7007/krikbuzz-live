import { hash, compare } from '@node-rs/bcrypt';
import jwt from 'jsonwebtoken';
import type { User } from './types';
import type { Db } from './store/db';
import { config } from './config';
import { log } from './log';

/** Accounts. Passwords are hashed off the main thread, so a login never delays a ball. */
const COST = 10;
const CACHE_MS = 60_000;
const TOKEN_DAYS = 7;

export class Users {
  /** `v` is the session version: raising it in the database ends every session made before. */
  private cache = new Map<string, { user: User; v: number; at: number }>();
  /** Compared against when the email is unknown, so both kinds of wrong login take the same time. */
  private dummy = hash('nobody has this password', COST);

  constructor(private db: Db) {}

  /** Null when the email is taken. */
  async create(email: string, password: string, name: string): Promise<User | null> {
    const rows = await this.db.query<User>(
      `INSERT INTO users (email, password_hash, name, role) VALUES ($1, $2, $3, 'fan') ON CONFLICT (email) DO NOTHING RETURNING id, email, name, role`,
      [email, await hash(password, COST), name]);
    return rows[0] ? this.remember(rows[0], 0) : null;
  }

  async login(email: string, password: string): Promise<User | null> {
    const [row] = await this.db.query<User & { password_hash: string; session_version: number }>('SELECT id, email, name, role, password_hash, session_version FROM users WHERE email = $1', [email]);
    const right = await compare(password, row?.password_hash ?? (await this.dummy)).catch(() => false);
    if (!row || !right) return null;
    return this.remember({ id: row.id, email: row.email, name: row.name, role: row.role }, row.session_version);
  }

  token(user: User): string {
    return jwt.sign({ v: this.cache.get(user.id)?.v ?? 0 }, config.jwtSecret, { algorithm: 'HS256', subject: user.id, expiresIn: `${TOKEN_DAYS}d` });
  }
  static readonly cookieMs = TOKEN_DAYS * 86_400_000;

  /** The token only says who somebody is. Their role always comes from the database. */
  async fromToken(token: string): Promise<User | null> {
    let id: string;
    let v: number;
    try {
      const claims = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
      if (typeof claims === 'string' || !claims.sub || !/^[0-9a-f-]{36}$/i.test(claims.sub)) return null;
      id = claims.sub;
      v = Number(claims.v ?? 0);
    } catch {
      return null;
    }
    const known = this.cache.get(id);
    if (known && Date.now() - known.at < CACHE_MS) return known.v === v ? known.user : null;
    try {
      const [row] = await this.db.query<User & { session_version: number }>('SELECT id, email, name, role, session_version FROM users WHERE id = $1', [id]);
      if (!row) { this.cache.delete(id); return null; }
      const { session_version, ...user } = row;
      this.remember(user, session_version);
      return session_version === v ? user : null;
    } catch (err) {
      if (known) return known.v === v ? known.user : null; // the database is away: what we last knew is better than logging everybody out
      throw err;
    }
  }

  /** Ends every session of this person, on every device. Other servers notice within a minute, when their cache runs out. */
  async endSessions(user: User): Promise<void> {
    const [row] = await this.db.query<{ session_version: number }>('UPDATE users SET session_version = session_version + 1 WHERE id = $1 RETURNING session_version', [user.id]);
    if (row) this.remember(user, row.session_version);
  }

  private remember(user: User, v: number): User {
    if (this.cache.size > 5000) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(user.id, { user, v, at: Date.now() });
    return user;
  }

  /** The two published test logins. Always present, always with the documented password. */
  async seed() {
    const accounts = [
      { email: 'fan@krikbuzz.test', password: 'fan-demo-2026', name: 'Demo Fan', role: 'fan' },
      { email: 'admin@krikbuzz.test', password: 'admin-demo-2026', name: 'Demo Admin', role: 'admin' },
    ];
    for (const a of accounts) {
      const [row] = await this.db.query<{ password_hash: string; role: string }>('SELECT password_hash, role FROM users WHERE email = $1', [a.email]);
      if (row && row.role === a.role && (await compare(a.password, row.password_hash).catch(() => false))) continue;
      await this.db.query(`INSERT INTO users (email, password_hash, name, role) VALUES ($1, $2, $3, $4)
        ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, name = EXCLUDED.name, role = EXCLUDED.role`,
      [a.email, await hash(a.password, COST), a.name, a.role]);
      log.info('users', `test login ready: ${a.email}`);
    }
  }
}

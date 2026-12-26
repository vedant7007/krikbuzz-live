import 'dotenv/config';
import { randomBytes } from 'crypto';
import path from 'path';

const env = process.env;
const production = env.NODE_ENV === 'production';
const number = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(n) ? n : fallback;
};

if (production && (env.JWT_SECRET ?? '').length < 32) {
  throw new Error('JWT_SECRET must be set to at least 32 characters in production');
}

if (!env.DATABASE_URL) throw new Error('DATABASE_URL must be set, see .env.example');

export const config = {
  production,
  port: number(env.PORT, 4000),
  databaseUrl: env.DATABASE_URL,
  redisUrl: env.REDIS_URL || null,
  // In development a random secret is fine: it only means sessions end when the server restarts.
  jwtSecret: env.JWT_SECRET || randomBytes(32).toString('hex'),
  corsOrigins: (env.CORS_ORIGIN ?? (production ? '' : 'http://localhost:3000')).split(',').map((s) => s.trim()).filter(Boolean),
  webDir: path.resolve(env.WEB_DIR || path.join(__dirname, '../../client/out')),
  ballIntervalMs: Math.max(50, number(env.BALL_INTERVAL_MS, 2800)),
  /** With nobody watching for this long, writes are batched so the free database can sleep. */
  idleAfterMs: number(env.IDLE_AFTER_MS, 90_000),
  idleFlushMs: number(env.IDLE_FLUSH_MS, 30 * 60_000),
  ai: {
    key: env.ANTHROPIC_API_KEY || null,
    baseUrl: env.ANTHROPIC_BASE_URL || undefined,
    model: env.AI_MODEL || 'claude-haiku-5-5',
    dailyBudgetUsd: Math.max(0, number(env.AI_DAILY_BUDGET_USD, 1)),
  },
  /** Render sets RENDER_EXTERNAL_URL itself. */
  externalUrl: env.RENDER_EXTERNAL_URL || null,
  keepAlive: env.KEEP_ALIVE !== '0',
  behindCloudflare: env.RENDER === 'true',
};

export const MATCH_ID = 'demo';

import type { Server } from 'http';
import compression from 'compression';
import cors from 'cors';
import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import type { EngineStatus } from './types';
import type { Db } from './store/db';
import type { FeedStore } from './store/feed-store';
import type { MatchModel } from './model';
import type { Audience } from './audience';
import type { Bus } from './bus';
import type { Feed } from './feed';
import type { Hub } from './hub';
import type { RateLimiter } from './limits';
import type { Users } from './users';
import type { AiClient } from './ai/client';
import type { Moderator } from './ai/moderation';
import type { Asker } from './ai/ask';
import type { Commentator } from './ai/commentary';
import type { Push } from './push';
import { config } from './config';
import { HttpError } from './http';
import { log } from './log';
import { authRoutes } from './routes/auth';
import { matchRoutes } from './routes/matches';
import { predictionRoutes } from './routes/predictions';
import { chatRoutes } from './routes/chat';
import { askRoutes } from './routes/ask';
import { pushRoutes } from './routes/push';
import { policy, webRoutes } from './web';

/** Every part of the server, built once in index.ts and handed to the routes. */
export interface App {
  db: Db; store: FeedStore; model: MatchModel; audience: Audience; bus: Bus; hub: Hub; feed: Feed;
  limits: RateLimiter; users: Users; ai: AiClient; commentator: Commentator; moderator: Moderator; asker: Asker; push: Push;
  ready: boolean;
  server?: Server;
}

export const KEEP_ALIVE_HEADER = 'x-krikbuzz-keepalive';

export function createHttp(app: App) {
  const web = express();
  web.disable('x-powered-by');
  web.set('trust proxy', 1);
  web.set('etag', 'weak');

  // The bare minimum for the host's health checks: no work, no logging, not counted as an audience.
  web.get('/api/health', (_req, res) => { res.set('Cache-Control', 'no-store').json({ status: 'ok' }); });

  web.use(helmet({
    contentSecurityPolicy: false, // set below; pages add the hashes of their own scripts
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    strictTransportSecurity: config.production ? { maxAge: 15552000 } : false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    xFrameOptions: { action: 'deny' },
  }));
  web.use((_req, res, next) => { res.setHeader('Content-Security-Policy', policy());
    // The microphone is for asking by voice. Nothing else is ever used.
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=(), payment=(), usb=()');
    next(); });
  web.use(compression());

  // Any tool may read the API or use a Bearer token. Cookies are only accepted from origins we name.
  web.use('/api', cors((req, done) => {
    const known = config.corsOrigins.includes(String(req.headers.origin));
    done(null, { origin: known ? req.headers.origin : '*', credentials: known, exposedHeaders: ['Retry-After'], maxAge: 600 });
  }));
  web.use('/api', (_req, res, next) => { app.audience.touch(); res.setHeader('Cache-Control', 'no-store'); next(); });
  web.use('/api', express.json({ limit: '16kb' }));

  web.get('/api/status', (_req, res) => {
    const status: EngineStatus = {
      uptimeSec: Math.round(process.uptime()), connections: app.hub.size, seq: app.model.seq, fanoutMs: app.hub.fanoutMs(),
      storage: { mode: app.audience.present() ? 'live' : 'idle', pendingWrites: app.store.pendingWrites, lastFlushAt: app.store.lastFlushAt },
      bus: app.bus.name,
      ai: app.ai.status(app.commentator.aiPct()),
    };
    res.json(status);
  });
  web.use('/api/auth', authRoutes(app));
  web.use('/api/push', pushRoutes(app));
  web.use('/api/matches', matchRoutes(app), predictionRoutes(app), chatRoutes(app), askRoutes(app));
  web.use('/api', () => { throw new HttpError(404, 'No such endpoint', 'not_found'); });

  web.use(webRoutes(() => { app.audience.touch(); return app.ready ? app.model.snapshotJson() : null; }));
  web.use((_req, res) => { res.status(404).type('text').send('Not found'); });

  const onError: ErrorRequestHandler = (err, req, res, _next) => {
    if (res.headersSent) { res.destroy(); return; }
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message, ...(err.code && { code: err.code }) });
    } else if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'The request body is not valid JSON', code: 'invalid' });
    } else if (err?.type === 'entity.too.large') {
      res.status(413).json({ error: 'That request is too large', code: 'too_large' });
    } else if (typeof err?.status === 'number' && err.status >= 400 && err.status < 500) {
      res.status(err.status).json({ error: 'That request is not valid', code: 'invalid' });
    } else {
      log.error('http', `${req.method} ${req.path}`, err);
      const away = isAway(err);
      res.status(away ? 503 : 500).json({ error: away ? 'The database is not answering. The match goes on; try this again in a minute.' : 'Something went wrong here. Try again.', code: away ? 'database_away' : 'internal' });
    }
  };
  web.use(onError);
  return web;
}

const isAway = (err: unknown) => {
  const e = err as { code?: string; message?: string };
  return /^(ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EHOST|ENETUNREACH|57P|08|53)/.test(e?.code ?? '') || /timeout|terminated|connection/i.test(e?.message ?? '');
};

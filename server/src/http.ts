import type { IncomingMessage } from 'http';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { z } from 'zod';
import type { User } from './types';
import type { App } from './app';
import { config } from './config';

/** Small pieces shared by the routes: errors, validation, who is asking and how often. */
export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string, public retryAfter?: number) { super(message); }
}

declare module 'express-serve-static-core' {
  interface Request { user?: User }
}

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const r = schema.safeParse(value ?? {});
  if (!r.success) throw new HttpError(400, r.error.issues[0]?.message ?? 'That request is not valid', 'invalid');
  return r.data;
}

/** Render puts Cloudflare in front, which always sets this header itself. Elsewhere trust one proxy hop. */
export function ipOf(req: IncomingMessage): string {
  const cf = config.behindCloudflare && req.headers['cf-connecting-ip'];
  if (typeof cf === 'string') return cf;
  const forwarded = config.production ? String(req.headers['x-forwarded-for'] ?? '').split(',').pop()?.trim() : '';
  return forwarded || req.socket.remoteAddress || 'unknown';
}

export const COOKIE = 'kb_session';
const cookieOf = (req: Request) => req.headers.cookie?.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);

export const cookieOptions = { httpOnly: true, secure: config.production, sameSite: 'lax' as const, path: '/' };

/** A cookie is sent by the browser whoever asks, so a change made with one must come from our own pages. */
function fromOurPages(req: Request): boolean {
  const origin = req.headers.origin;
  if (origin) {
    if (config.corsOrigins.includes(origin)) return true;
    try { return new URL(origin).host === req.headers.host; } catch { return false; }
  }
  const site = req.headers['sec-fetch-site'];
  return site === 'same-origin' || site === 'none';
}

/** The logged-in user, or null. Bearer token first, then the session cookie. */
export async function whoIs(app: App, req: Request): Promise<User | null> {
  const bearer = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
  if (bearer) return app.users.fromToken(bearer);
  const cookie = cookieOf(req);
  if (!cookie) return null;
  if (!['GET', 'HEAD'].includes(req.method) && !fromOurPages(req)) throw new HttpError(403, 'That request did not come from this site', 'cross_site');
  return app.users.fromToken(cookie);
}

export const requireAuth = (app: App): RequestHandler => async (req, res, next) => {
  const user = await whoIs(app, req);
  if (!user) {
    res.setHeader('WWW-Authenticate', 'Bearer');
    throw new HttpError(401, 'Log in to do that', 'unauthenticated');
  }
  req.user = user;
  next();
};

export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (req.user?.role !== 'admin') throw new HttpError(403, 'Only an admin can do that', 'forbidden');
  next();
};

export async function limit(app: App, res: Response, key: string, max: number, windowMs: number, message: string) {
  const v = await app.limits.hit(key, max, windowMs);
  if (!v.ok) {
    res.setHeader('Retry-After', String(v.retryAfter));
    throw new HttpError(429, message, 'rate_limited', v.retryAfter);
  }
}

/** 404 for any match but ours, 503 in the moments before the match is loaded. */
export const knownMatch = (app: App): RequestHandler => (req: Request, _res: Response, next: NextFunction) => {
  if (req.params.id !== app.model.matchId) throw new HttpError(404, 'No such match', 'not_found');
  if (!app.ready) throw new HttpError(503, 'The match is starting up, try again in a moment', 'starting');
  next();
};

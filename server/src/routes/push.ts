import { Router } from 'express';
import { z } from 'zod';
import type { App } from '../app';
import { HttpError, ipOf, limit, parse } from '../http';
import { isPushService } from '../push';

const endpoint = z.string('endpoint is required').max(1000).refine(isPushService, 'That is not a known push service');
const base64 = z.string().regex(/^[\w-]+={0,2}$/, 'The subscription keys are not valid');
const subscribe = z.object({ subscription: z.object({ endpoint, keys: z.object({ p256dh: base64.min(80).max(100), auth: base64.min(16).max(32) }) }, 'subscription is required') });

/** No account needed: a browser subscribes, not a person. */
export function pushRoutes(app: App) {
  const r = Router();
  r.get('/key', (_req, res) => {
    if (!app.push.key) throw new HttpError(503, 'Alerts are starting up, try again in a moment', 'starting');
    res.json({ key: app.push.key });
  });
  r.use(async (req, res, next) => { await limit(app, res, `push:${ipOf(req)}`, 30, 60_000, 'Too many requests, try again in a minute.'); next(); });
  r.post('/subscribe', async (req, res) => {
    const { subscription } = parse(subscribe, req.body);
    if (!(await app.push.add(subscription))) throw new HttpError(503, 'Alerts are full right now', 'full');
    res.status(201).json({ ok: true });
  });
  r.delete('/subscribe', async (req, res) => {
    await app.push.remove(parse(z.object({ endpoint }), req.body).endpoint);
    res.json({ ok: true });
  });
  r.post('/test', async (req, res) => {
    const sent = await app.push.test(parse(z.object({ endpoint }), req.body).endpoint);
    if (sent === null) throw new HttpError(404, 'Turn alerts on first', 'not_subscribed');
    if (!sent) throw new HttpError(502, 'The push service did not accept the message', 'push_failed');
    res.json({ ok: true });
  });
  return r;
}

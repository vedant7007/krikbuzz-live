import { Router } from 'express';
import { z } from 'zod';
import type { App } from '../app';
import { HttpError, knownMatch, limit, parse, requireAdmin, requireAuth } from '../http';
import { cardOf } from '../engine/reducer';

/** Everything here is read from memory; only simulate changes anything. */
export function matchRoutes(app: App) {
  const r = Router();
  const { model } = app;

  r.get('/', (_req, res) => {
    if (!app.ready) throw new HttpError(503, 'The match is starting up, try again in a moment', 'starting');
    res.json({ matches: [{ ...model.info(), game: model.state.game, seq: model.seq, score: model.score() }] });
  });

  r.use('/:id', knownMatch(app));

  r.get('/:id', (_req, res) => { res.json({ match: { ...model.info(), game: model.state.game, seq: model.seq }, score: model.score() }); });
  r.get('/:id/state', (_req, res) => { res.type('json').send(model.snapshotJson()); });
  r.get('/:id/scorecard', (_req, res) => { res.json({ innings: model.state.innings.map(cardOf) }); });
  r.get('/:id/games', (_req, res) => { res.json({ games: model.games }); });
  r.get('/:id/balls', (req, res) => {
    const since = req.query.since ?? '0';
    if (typeof since !== 'string' || !/^-?\d+$/.test(since.trim())) throw new HttpError(400, 'since must be a whole number', 'invalid');
    res.json({ balls: model.ballsSince(Number(since)).map((b) => ({ type: 'ball', ...b.d })) }); // the same shape as on the socket
  });
  r.get('/:id/leaderboard', (req, res) => {
    const scope = parse(z.enum(['all', 'game'], 'scope must be all or game'), req.query.scope ?? 'all');
    res.json({ leaderboard: model.book.leaderboard(scope === 'game' ? model.state.game : undefined) });
  });

  const order = z.object({ outcome: z.enum(['wicket', 'six', 'four', 'dot'], 'outcome must be wicket, six, four or dot').nullish() });
  r.post('/:id/simulate', requireAuth(app), requireAdmin, async (req, res) => {
    const { outcome } = parse(order, req.body);
    await limit(app, res, `simulate:${req.user!.id}`, 2, 1000, 'One moment: two balls a second at most.');
    const ball = await app.feed.simulate(outcome ?? undefined);
    if (!ball) throw new HttpError(503, 'The match server did not answer, try again', 'busy');
    res.json({ ball: { type: 'ball', ...ball } });
  });
  return r;
}

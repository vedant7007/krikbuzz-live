import { Router } from 'express';
import { z } from 'zod';
import type { App } from '../app';
import { HttpError, parse, requireAuth } from '../http';
import { toWire } from '../predictions';
import type { SavedPrediction } from '../store/feed-store';
import { isOutage } from '../store/db';
import { log } from '../log';

const body = z.object({
  innings: z.union([z.literal(1), z.literal(2)], 'innings must be 1 or 2'),
  over: z.int('over must be a whole number from 0 to 19').min(0, 'over must be 0 or more').max(19, 'over must be 19 or less'),
  bucket: z.enum(['0-5', '6-10', '11+'], 'bucket must be 0-5, 6-10 or 11+'),
});

export function predictionRoutes(app: App) {
  const r = Router();
  const { model, db } = app;

  r.post('/:id/predictions', requireAuth(app), async (req, res) => {
    const { innings, over, bucket } = parse(body, req.body);
    const user = req.user!;
    const open = model.nextOpenOver();
    // The feed closes an over the moment its first ball is decided, in this same thread, so this check cannot race it.
    if (innings < open.innings || (innings === open.innings && over < open.over)) {
      throw new HttpError(409, 'That over has already started', 'over_started');
    }
    const p: SavedPrediction = { userId: user.id, name: user.name, game: open.game, innings, over, bucket, settled: false, points: null, overRuns: null, at: Date.now() };
    if (!model.book.add(p)) throw new HttpError(409, 'You have already predicted that over', 'already_predicted');

    const params = [model.matchId, p.game, p.userId, innings, over, bucket];
    const saving = db.query<{ id: string }>(`
      INSERT INTO predictions (match_id, game, user_id, innings, over, bucket)
      SELECT $1::text, $2::int, $3::uuid, $4::smallint, $5::smallint, $6::text
      WHERE NOT EXISTS (SELECT 1 FROM deliveries WHERE match_id = $1 AND game = $2 AND innings = $4 AND over = $5)
      ON CONFLICT DO NOTHING RETURNING id`, params).then((rows) => (rows.length ? 'saved' as const : 'refused' as const));

    try {
      if ((await saving) === 'refused') {
        // Another server took this fan's prediction, or its ball reached the database first.
        model.book.remove(p);
        const [mine] = await db.query('SELECT 1 FROM predictions WHERE match_id = $1 AND game = $2 AND user_id = $3 AND innings = $4 AND over = $5', params.slice(0, 5));
        throw mine ? new HttpError(409, 'You have already predicted that over', 'already_predicted') : new HttpError(409, 'That over has already started', 'over_started');
      }
    } catch (err) {
      if (err instanceof HttpError) throw err;
      if (!isOutage(err)) { model.book.remove(p); throw err; }
      // The database is away. The prediction stands in memory and is written when it returns.
      log.warn('predictions', 'saved in memory for now', err);
      app.store.job('INSERT INTO predictions (match_id, game, user_id, innings, over, bucket) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING', params);
    }
    model.touch();
    app.bus.publish({ kind: 'prediction', prediction: p });
    res.status(201).json({ prediction: toWire(p) });
  });

  r.get('/:id/predictions/me', requireAuth(app), (req, res) => { res.json({ predictions: model.book.mine(req.user!.id) }); });
  return r;
}

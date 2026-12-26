import { Router } from 'express';
import { z } from 'zod';
import type { App } from '../app';
import { limit, parse, requireAuth } from '../http';

const body = z.object({ question: z.string('Ask a question').trim().min(1, 'Ask a question').max(300, 'Keep it to 300 characters') });

export function askRoutes(app: App) {
  const r = Router();
  r.post('/:id/ask', requireAuth(app), async (req, res) => {
    const { question } = parse(body, req.body);
    await limit(app, res, `ask:${req.user!.id}`, 10, 60_000, 'Ten questions a minute is the limit. Try again shortly.');
    res.json(await app.asker.answer(question));
  });
  return r;
}

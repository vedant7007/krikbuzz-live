import { Router } from 'express';
import { z } from 'zod';
import type { App } from '../app';
import { HttpError, limit, parse, requireAuth } from '../http';
import type { ChatMessage } from '../types';
import { log } from '../log';

const body = z.object({
  text: z.string('Write a message first').trim().min(1, 'Write a message first').max(280, 'Keep it to 280 characters')
    .regex(/^[^\p{Cc}\u2028\u2029]*$/u, 'Keep it to one line of ordinary text'),
});

export function chatRoutes(app: App) {
  const r = Router();
  const { model } = app;

  r.get('/:id/chat', (_req, res) => { res.json({ messages: model.chat }); });

  r.post('/:id/chat', requireAuth(app), async (req, res) => {
    const { text } = parse(body, req.body);
    const user = req.user!;
    await limit(app, res, `chat:${user.id}`, 5, 10_000, 'Slow down a little: five messages every ten seconds.');
    if (!(await app.moderator.allows(text))) throw new HttpError(422, 'That message was blocked. Keep it friendly.', 'moderated');

    const message: ChatMessage = { id: 0, userId: user.id, name: user.name, text, at: new Date().toISOString() };
    const insert = 'INSERT INTO chat_messages (match_id, user_id, name, text, at) VALUES ($1, $2, $3, $4, $5) RETURNING id';
    const params = [model.matchId, user.id, user.name, text, message.at];
    try {
      const [row] = await app.db.query<{ id: string }>(insert, params);
      message.id = Number(row.id);
    } catch (err) {
      log.warn('chat', 'message kept in memory for now', err);
      message.id = Date.now(); // far above any stored id, so it sorts last and is unique enough for fifty messages
      app.store.job(insert, params);
    }
    app.feed.emit({ type: 'chat', message });
    res.status(201).json({ message });
  });
  return r;
}

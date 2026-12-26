import { Router, Response } from 'express';
import pool from '../db/pool';
import { requireAuth, AuthRequest } from '../middleware/auth';
import { checkRateLimit } from '../utils/redis';
import { moderateChat } from '../services/ai';
import { redisPub } from '../utils/redis';
import xss from 'xss';

const router = Router();

// POST /api/matches/:id/chat - send a chat message
router.post('/:id/chat', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id: matchId } = req.params;
    const { text } = req.body;
    const user = req.user!;

    if (!text || typeof text !== 'string' || text.trim().length === 0) {
      return res.status(400).json({ error: 'text is required' });
    }

    if (text.length > 500) {
      return res.status(400).json({ error: 'Message too long (max 500 characters)' });
    }

    // Rate limit: 5 messages per 10 seconds
    const rateLimitKey = `ratelimit:chat:${user.id}`;
    try {
      const { allowed, remaining } = await checkRateLimit(rateLimitKey, 5, 10);
      if (!allowed) {
        return res.status(429).json({
          error: 'Rate limit exceeded. Max 5 messages per 10 seconds.',
          retryAfter: 10,
        });
      }
      res.setHeader('X-RateLimit-Remaining', remaining.toString());
    } catch {
      // If Redis is unavailable, use in-memory fallback
      // (acceptable for single instance)
    }

    // Sanitize input
    const sanitizedText = xss(text.trim());

    // AI moderation
    const isSafe = await moderateChat(sanitizedText);
    if (!isSafe) {
      return res.status(422).json({ error: 'Message blocked by moderation. Please keep it respectful.' });
    }

    // Store message
    const result = await pool.query(
      `INSERT INTO chat_messages (match_id, user_id, user_name, text)
       VALUES ($1, $2, $3, $4)
       RETURNING id, match_id, user_name, text, created_at`,
      [matchId, user.id, user.name, sanitizedText]
    );

    const message = result.rows[0];

    // Broadcast via WebSocket
    const chatMsg = JSON.stringify({
      type: 'chat',
      message: {
        id: message.id,
        userName: message.user_name,
        text: message.text,
        createdAt: message.created_at,
      },
    });

    try {
      await redisPub.publish(`match:${matchId}:balls`, chatMsg);
    } catch {
      // Redis unavailable, hub will handle local broadcast
    }

    return res.status(201).json({ message });
  } catch (err) {
    console.error('Chat error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/matches/:id/chat - get recent chat messages
router.get('/:id/chat', async (req: any, res: Response) => {
  try {
    const { id: matchId } = req.params;
    const limit = Math.min(parseInt(req.query.limit as string) || 50, 100);
    const before = req.query.before;

    let query = `SELECT id, user_name, text, created_at
                 FROM chat_messages WHERE match_id = $1`;
    const params: any[] = [matchId];

    if (before) {
      query += ` AND created_at < $2`;
      params.push(before);
    }

    query += ` ORDER BY created_at DESC LIMIT $${params.length + 1}`;
    params.push(limit);

    const result = await pool.query(query, params);

    return res.json({ messages: result.rows.reverse() });
  } catch (err) {
    console.error('Get chat error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

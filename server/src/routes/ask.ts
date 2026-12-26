import { Router, Response } from 'express';
import { requireAuth, AuthRequest } from '../middleware/auth';
import { askTheMatch } from '../services/ai';
import { checkRateLimit } from '../utils/redis';

const router = Router();

// POST /api/matches/:id/ask - ask the match AI a question
router.post('/:id/ask', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id: matchId } = req.params;
    const { question } = req.body;

    if (!question || typeof question !== 'string' || question.trim().length === 0) {
      return res.status(400).json({ error: 'question is required' });
    }

    if (question.length > 500) {
      return res.status(400).json({ error: 'Question too long (max 500 characters)' });
    }

    // Rate limit: 10 questions per minute
    try {
      const { allowed } = await checkRateLimit(`ratelimit:ask:${req.user!.id}`, 10, 60);
      if (!allowed) {
        return res.status(429).json({ error: 'Rate limit exceeded. Max 10 questions per minute.' });
      }
    } catch {
      // Redis unavailable, skip rate limit
    }

    const answer = await askTheMatch(matchId as string, question.trim());

    return res.json({ answer });
  } catch (err) {
    console.error('Ask the match error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

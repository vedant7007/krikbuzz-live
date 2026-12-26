import { Router, Response } from 'express';
import pool from '../db/pool';
import { requireAuth, AuthRequest } from '../middleware/auth';

const router = Router();

// POST /api/matches/:id/predictions - make a prediction
router.post('/:id/predictions', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id: matchId } = req.params;
    const { innings, over, bucket } = req.body;
    const userId = req.user!.id;

    // Validate bucket
    const validBuckets = ['0-5', '6-10', '11+'];
    if (!validBuckets.includes(bucket)) {
      return res.status(400).json({ error: 'Invalid bucket. Must be one of: 0-5, 6-10, 11+' });
    }

    if (innings === undefined || over === undefined) {
      return res.status(400).json({ error: 'innings and over are required' });
    }

    const inningsNum = parseInt(innings);
    const overNum = parseInt(over);

    if (isNaN(inningsNum) || isNaN(overNum) || inningsNum < 1 || inningsNum > 2 || overNum < 0) {
      return res.status(400).json({ error: 'Invalid innings or over number' });
    }

    // Check if the over has already started (any ball bowled in this over)
    const overStarted = await pool.query(
      `SELECT 1 FROM balls
       WHERE match_id = $1 AND innings = $2 AND over_number = $3 AND is_legal = TRUE
       LIMIT 1`,
      [matchId, inningsNum, overNum]
    );

    if (overStarted.rows.length > 0) {
      return res.status(409).json({ error: 'This over has already started. Predictions are locked.' });
    }

    // Check for duplicate prediction (one per fan per over)
    const existing = await pool.query(
      `SELECT id FROM predictions
       WHERE match_id = $1 AND user_id = $2 AND innings = $3 AND over_number = $4`,
      [matchId, userId, inningsNum, overNum]
    );

    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'You already predicted for this over' });
    }

    // Insert prediction
    const result = await pool.query(
      `INSERT INTO predictions (match_id, user_id, innings, over_number, bucket)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, match_id, innings, over_number, bucket, score, settled, created_at`,
      [matchId, userId, inningsNum, overNum, bucket]
    );

    return res.status(201).json({ prediction: result.rows[0] });
  } catch (err: any) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'You already predicted for this over' });
    }
    console.error('Prediction error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/matches/:id/predictions/my - get user's predictions
router.get('/:id/predictions/my', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id: matchId } = req.params;
    const userId = req.user!.id;

    const result = await pool.query(
      `SELECT id, innings, over_number, bucket, score, settled, created_at
       FROM predictions
       WHERE match_id = $1 AND user_id = $2
       ORDER BY innings, over_number`,
      [matchId, userId]
    );

    return res.json({ predictions: result.rows });
  } catch (err) {
    console.error('Get predictions error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

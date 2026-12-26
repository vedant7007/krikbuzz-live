import { Router, Request, Response } from 'express';
import pool from '../db/pool';
import { requireAuth, requireAdmin, AuthRequest } from '../middleware/auth';

const router = Router();

// GET /api/matches - list all matches
router.get('/', async (_req: Request, res: Response) => {
  try {
    const result = await pool.query(
      'SELECT id, team1, team2, venue, format, status, innings, target, created_at FROM matches ORDER BY created_at DESC'
    );
    return res.json({ matches: result.rows });
  } catch (err) {
    console.error('List matches error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/matches/:id - get match details with scorecard
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const matchResult = await pool.query('SELECT * FROM matches WHERE id = $1', [id]);

    if (matchResult.rows.length === 0) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const match = matchResult.rows[0];

    // Compute live scorecard from balls
    const ballsResult = await pool.query(
      `SELECT innings, runs, extras, is_legal, is_wicket, batsman, bowler, over_number
       FROM balls WHERE match_id = $1 ORDER BY seq ASC`,
      [id]
    );

    const scorecard = computeScorecard(ballsResult.rows);

    return res.json({ match, scorecard });
  } catch (err) {
    console.error('Get match error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/matches/:id/balls - get balls with optional since filter
router.get('/:id/balls', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const since = parseInt(req.query.since as string) || 0;
    const limit = Math.min(parseInt(req.query.limit as string) || 1000, 1000);

    const result = await pool.query(
      `SELECT match_id, seq, innings, over_number, ball_number, is_legal,
              runs, extras, extra_type, is_wicket, wicket_type,
              batsman, bowler, non_striker, commentary, created_at
       FROM balls WHERE match_id = $1 AND seq > $2
       ORDER BY seq ASC LIMIT $3`,
      [id, since, limit]
    );

    return res.json({ balls: result.rows });
  } catch (err) {
    console.error('Get balls error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/matches/:id/scorecard - full detailed scorecard
router.get('/:id/scorecard', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const ballsResult = await pool.query(
      `SELECT * FROM balls WHERE match_id = $1 ORDER BY seq ASC`,
      [id]
    );

    const matchResult = await pool.query('SELECT * FROM matches WHERE id = $1', [id]);
    if (matchResult.rows.length === 0) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const scorecard = computeDetailedScorecard(ballsResult.rows, matchResult.rows[0]);
    return res.json(scorecard);
  } catch (err) {
    console.error('Get scorecard error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/matches/:id/simulate - admin only, trigger a ball
router.post('/:id/simulate', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  return res.json({ message: 'Simulation is running automatically for the demo match' });
});

// GET /api/matches/:id/leaderboard
router.get('/:id/leaderboard', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const result = await pool.query(
      `SELECT u.id, u.name, SUM(p.score) as total_score, COUNT(p.id) as predictions_made,
              COUNT(CASE WHEN p.score = 10 THEN 1 END) as exact_predictions
       FROM predictions p
       JOIN users u ON p.user_id = u.id
       WHERE p.match_id = $1 AND p.settled = TRUE
       GROUP BY u.id, u.name
       ORDER BY total_score DESC
       LIMIT 100`,
      [id]
    );

    return res.json({
      leaderboard: result.rows.map((row, idx) => ({
        rank: idx + 1,
        userId: row.id,
        name: row.name,
        score: parseInt(row.total_score) || 0,
        predictionsMade: parseInt(row.predictions_made) || 0,
        exactPredictions: parseInt(row.exact_predictions) || 0,
      })),
    });
  } catch (err) {
    console.error('Leaderboard error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

function computeScorecard(balls: any[]) {
  const innings: Record<number, any> = {};

  for (const ball of balls) {
    if (!innings[ball.innings]) {
      innings[ball.innings] = { runs: 0, wickets: 0, legalBalls: 0, fours: 0, sixes: 0 };
    }
    const inn = innings[ball.innings];
    inn.runs += ball.runs + ball.extras;
    if (ball.is_legal) inn.legalBalls++;
    if (ball.is_wicket) inn.wickets++;
    if (ball.runs === 4) inn.fours++;
    if (ball.runs === 6) inn.sixes++;
  }

  return Object.entries(innings).map(([num, data]: [string, any]) => ({
    innings: parseInt(num),
    runs: data.runs,
    wickets: data.wickets,
    overs: `${Math.floor(data.legalBalls / 6)}.${data.legalBalls % 6}`,
    runRate: data.legalBalls > 0 ? ((data.runs / data.legalBalls) * 6).toFixed(2) : '0.00',
    fours: data.fours,
    sixes: data.sixes,
  }));
}

function computeDetailedScorecard(balls: any[], match: any) {
  const batting: Record<string, Record<string, any>> = { 1: {}, 2: {} };
  const bowling: Record<string, Record<string, any>> = { 1: {}, 2: {} };
  const overSummary: Record<string, any[]> = { 1: [], 2: [] };

  for (const ball of balls) {
    const innKey = ball.innings.toString();

    // Batting stats
    if (!batting[innKey][ball.batsman]) {
      batting[innKey][ball.batsman] = { name: ball.batsman, runs: 0, balls: 0, fours: 0, sixes: 0, isOut: false, dismissal: '' };
    }
    const bat = batting[innKey][ball.batsman];
    bat.runs += ball.runs;
    if (ball.is_legal) bat.balls++;
    if (ball.runs === 4) bat.fours++;
    if (ball.runs === 6) bat.sixes++;
    if (ball.is_wicket) {
      bat.isOut = true;
      bat.dismissal = ball.wicket_type;
    }

    // Bowling stats
    if (!bowling[innKey][ball.bowler]) {
      bowling[innKey][ball.bowler] = { name: ball.bowler, overs: 0, legalBalls: 0, runs: 0, wickets: 0, maidens: 0, extras: 0 };
    }
    const bowl = bowling[innKey][ball.bowler];
    bowl.runs += ball.runs + ball.extras;
    if (ball.is_legal) bowl.legalBalls++;
    if (ball.is_wicket) bowl.wickets++;
    if (ball.extras > 0) bowl.extras += ball.extras;
    bowl.overs = `${Math.floor(bowl.legalBalls / 6)}.${bowl.legalBalls % 6}`;
  }

  return {
    match,
    innings: [1, 2].map(inn => {
      const innBalls = balls.filter(b => b.innings === inn);
      const totalRuns = innBalls.reduce((s, b) => s + b.runs + b.extras, 0);
      const totalWickets = innBalls.filter(b => b.is_wicket).length;
      const legalBalls = innBalls.filter(b => b.is_legal).length;

      return {
        innings: inn,
        total: `${totalRuns}/${totalWickets}`,
        overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
        batting: Object.values(batting[inn.toString()] || {}),
        bowling: Object.values(bowling[inn.toString()] || {}),
      };
    }),
  };
}

export default router;

import { Router, Request, Response } from 'express';
import pool from '../db/pool';
import { redis } from '../utils/redis';

const router = Router();

// GET /api/health - basic health check (required by contract)
router.get('/', (_req: Request, res: Response) => {
  res.json({ status: 'ok' });
});

// GET /api/health/detailed - detailed health with dependencies
router.get('/detailed', async (_req: Request, res: Response) => {
  const checks: Record<string, any> = {
    server: { status: 'ok', uptime: process.uptime() },
    database: { status: 'unknown' },
    redis: { status: 'unknown' },
  };

  try {
    await pool.query('SELECT 1');
    checks.database = { status: 'ok' };
  } catch (err) {
    checks.database = { status: 'error', message: (err as Error).message };
  }

  try {
    await redis.ping();
    checks.redis = { status: 'ok' };
  } catch (err) {
    checks.redis = { status: 'unavailable', message: 'Running without Redis (single-instance mode)' };
  }

  const allOk = checks.database.status === 'ok';
  res.status(allOk ? 200 : 503).json({
    status: allOk ? 'ok' : 'degraded',
    checks,
    timestamp: new Date().toISOString(),
  });
});

export default router;

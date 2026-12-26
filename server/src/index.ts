import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import http from 'http';
import dotenv from 'dotenv';
import pool from './db/pool';
import { connectRedis } from './utils/redis';
import { WebSocketHub } from './websocket/hub';
import { BallSimulator } from './services/simulator';

import authRoutes from './routes/auth';
import matchRoutes from './routes/matches';
import predictionRoutes from './routes/predictions';
import chatRoutes from './routes/chat';
import askRoutes from './routes/ask';

dotenv.config();

const app = express();
const server = http.createServer(app);

// Middleware
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({
  origin: process.env.CORS_ORIGIN?.split(',') || ['http://localhost:3000', 'http://localhost:3001'],
  credentials: true,
}));
app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/matches', matchRoutes);
app.use('/api/matches', predictionRoutes);
app.use('/api/matches', chatRoutes);
app.use('/api/matches', askRoutes);

// WebSocket stats endpoint
app.get('/api/ws/stats', (_req, res) => {
  res.json(hub?.getStats() || { totalConnections: 0, rooms: {} });
});

// Error handler
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

let hub: WebSocketHub;

async function runMigrations() {
  const migration = (await import('./db/migrate')).default;
  await pool.query(migration);
  console.log('Database migrations complete');
}

async function start() {
  const PORT = parseInt(process.env.PORT || '4000', 10);

  try {
    // Run migrations
    await runMigrations();

    // Connect Redis (non-blocking, works without it)
    await connectRedis().catch(() => console.warn('Running without Redis'));

    // Initialize WebSocket Hub
    hub = new WebSocketHub(server);

    // Initialize Ball Simulator for the demo match
    const simulator = new BallSimulator('demo', 3000);
    await simulator.initialize();

    // Wire simulator to hub for local broadcast (single-instance mode)
    simulator.onBall = (message: string) => {
      hub.broadcastLocal('demo', message);
    };

    simulator.start();

    server.listen(PORT, '0.0.0.0', () => {
      console.log(`Krikbuzz Live server running on port ${PORT}`);
      console.log(`REST API: http://localhost:${PORT}/api`);
      console.log(`WebSocket: ws://localhost:${PORT}/ws`);
      console.log(`Health: http://localhost:${PORT}/api/health`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

start();

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down...');
  server.close(() => {
    pool.end();
    process.exit(0);
  });
});

import { WebSocketServer, WebSocket } from 'ws';
import { IncomingMessage } from 'http';
import { Server } from 'http';
import { URL } from 'url';
import pool from '../db/pool';
import { redisSub } from '../utils/redis';
import { verifyToken } from '../middleware/auth';

interface FanConnection {
  ws: WebSocket;
  matchId: string;
  userId?: string;
  userName?: string;
  mode: 'replaying' | 'live';
  liveQueue: string[]; // messages queued while replaying
  lastSeq: number;
  pingTimer?: NodeJS.Timeout;
}

export class WebSocketHub {
  private wss: WebSocketServer;
  private rooms: Map<string, Set<FanConnection>> = new Map();
  private connections: Set<FanConnection> = new Set();
  private redisSubscribed: Set<string> = new Set();

  constructor(server: Server) {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.wss.on('connection', (ws, req) => this.handleConnection(ws, req));
    this.setupRedisSubscriber();
    console.log('WebSocket hub initialized on /ws');
  }

  private setupRedisSubscriber() {
    redisSub.on('pmessage', (_pattern: string, channel: string, message: string) => {
      // channel format: match:<matchId>:balls
      const matchId = channel.split(':')[1];
      if (matchId) {
        this.broadcastToRoom(matchId, message);
      }
    });

    // Subscribe to pattern for all matches
    redisSub.psubscribe('match:*:balls').catch(() => {
      console.warn('Redis psubscribe failed, using local broadcast only');
    });
  }

  private async handleConnection(ws: WebSocket, req: IncomingMessage) {
    const url = new URL(req.url || '', `http://${req.headers.host}`);
    const matchId = url.searchParams.get('matchId');
    const sinceParam = url.searchParams.get('since');
    const token = url.searchParams.get('token');
    const since = sinceParam ? parseInt(sinceParam, 10) : 0;

    if (!matchId) {
      ws.close(4000, 'matchId query parameter required');
      return;
    }

    // Optional auth (authenticated users get more features)
    let userId: string | undefined;
    let userName: string | undefined;
    if (token) {
      const user = verifyToken(token);
      if (user) {
        userId = user.id;
        userName = user.name;
      }
    }

    const fan: FanConnection = {
      ws,
      matchId,
      userId,
      userName,
      mode: 'replaying',
      liveQueue: [],
      lastSeq: since,
    };

    // Add to room
    if (!this.rooms.has(matchId)) {
      this.rooms.set(matchId, new Set());
    }
    this.rooms.get(matchId)!.add(fan);
    this.connections.add(fan);

    // Setup ping/pong for connection health
    fan.pingTimer = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.ping();
      }
    }, 30000);

    ws.on('pong', () => {
      // Connection is alive
    });

    ws.on('close', () => this.handleDisconnect(fan));
    ws.on('error', () => this.handleDisconnect(fan));

    // Send connection confirmation
    this.sendToFan(fan, JSON.stringify({
      type: 'connected',
      matchId,
      since,
    }));

    // Replay missed balls
    await this.replayBalls(fan, matchId, since);
  }

  private async replayBalls(fan: FanConnection, matchId: string, since: number) {
    try {
      // Query all balls after the client's last known seq
      const result = await pool.query(
        `SELECT match_id, seq, innings, over_number, ball_number, is_legal,
                runs, extras, extra_type, is_wicket, wicket_type,
                batsman, bowler, non_striker, commentary
         FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC`,
        [matchId, since]
      );

      // Send each missed ball in order
      for (const ball of result.rows) {
        if (fan.ws.readyState !== WebSocket.OPEN) return;

        this.sendToFan(fan, JSON.stringify({
          type: 'ball',
          seq: ball.seq,
          ball,
          replay: true,
        }));
        fan.lastSeq = ball.seq;
      }

      // Switch to live mode
      fan.mode = 'live';

      // Flush queued live messages (deduped by seq)
      for (const msg of fan.liveQueue) {
        try {
          const parsed = JSON.parse(msg);
          if (parsed.seq && parsed.seq <= fan.lastSeq) continue; // dedup
          if (fan.ws.readyState === WebSocket.OPEN) {
            fan.ws.send(msg);
            if (parsed.seq) fan.lastSeq = parsed.seq;
          }
        } catch {
          // Send non-ball messages (commentary, predictions, etc.)
          if (fan.ws.readyState === WebSocket.OPEN) {
            fan.ws.send(msg);
          }
        }
      }
      fan.liveQueue = [];

      // Send replay complete signal
      this.sendToFan(fan, JSON.stringify({
        type: 'replay_complete',
        lastSeq: fan.lastSeq,
      }));

    } catch (err) {
      console.error(`Replay failed for match ${matchId}:`, err);
      // Still switch to live mode even if replay fails
      fan.mode = 'live';
      fan.liveQueue = [];
    }
  }

  private sendToFan(fan: FanConnection, message: string) {
    if (fan.ws.readyState === WebSocket.OPEN) {
      fan.ws.send(message);
    }
  }

  broadcastToRoom(matchId: string, message: string) {
    const room = this.rooms.get(matchId);
    if (!room) return;

    const deadConnections: FanConnection[] = [];

    for (const fan of room) {
      if (fan.ws.readyState !== WebSocket.OPEN) {
        deadConnections.push(fan);
        continue;
      }

      if (fan.mode === 'replaying') {
        // Queue live messages while replaying
        fan.liveQueue.push(message);
        // Safety: drop connection if queue gets too large (slow consumer)
        if (fan.liveQueue.length > 1000) {
          fan.ws.close(4001, 'Consumer too slow');
          deadConnections.push(fan);
        }
        continue;
      }

      // Live mode: send immediately with dedup
      try {
        const parsed = JSON.parse(message);
        if (parsed.seq && parsed.seq <= fan.lastSeq) continue;
        fan.ws.send(message);
        if (parsed.seq) fan.lastSeq = parsed.seq;
      } catch {
        fan.ws.send(message);
      }
    }

    // Clean up dead connections
    for (const dead of deadConnections) {
      this.handleDisconnect(dead);
    }
  }

  // Local broadcast (for single-instance mode without Redis)
  broadcastLocal(matchId: string, message: string) {
    this.broadcastToRoom(matchId, message);
  }

  private handleDisconnect(fan: FanConnection) {
    if (fan.pingTimer) clearInterval(fan.pingTimer);

    const room = this.rooms.get(fan.matchId);
    if (room) {
      room.delete(fan);
      if (room.size === 0) {
        this.rooms.delete(fan.matchId);
      }
    }
    this.connections.delete(fan);
  }

  getStats() {
    const stats: Record<string, number> = {};
    for (const [matchId, room] of this.rooms) {
      stats[matchId] = room.size;
    }
    return {
      totalConnections: this.connections.size,
      rooms: stats,
    };
  }
}

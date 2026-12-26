import type { IncomingMessage, Server } from 'http';
import { performance } from 'perf_hooks';
import { WebSocketServer, type WebSocket } from 'ws';
import type { Delivery, Score, ServerMessage, TeamId } from './types';
import type { MatchModel } from './model';
import type { Audience } from './audience';
import type { Bus } from './bus';
import { log } from './log';

/**
 * Every connected fan. The important property is that a reconnecting fan misses nothing:
 * the replay is read from memory and sent in the same synchronous step in which the socket
 * joins the room. Node runs that step to the end before anything else, so no ball can be
 * announced between the last replayed one and the first live one.
 */
const MAX_BUFFERED = 1024 * 1024;     // a fan this far behind is dropped; they reconnect and get a replay
const MAX_PER_IP = 200;
const MAX_FANS = 3000;
const PING_MS = 25_000;
const MAX_MESSAGES = 30;              // a second. The site sends a handful; more than this is somebody flooding

interface Fan { ip: string; alive: boolean; lastSeq: number; allowance: number; cheers: number; messages: number; window: number }

export class Hub {
  private wss: WebSocketServer;
  private fans = new Map<WebSocket, Fan>();
  private perIp = new Map<string, number>();
  private cheers = { GOL: 0, KON: 0 };
  private remoteCheers = { GOL: 0, KON: 0 };
  private fanout: number[] = [];
  private timers: NodeJS.Timeout[] = [];

  constructor(private model: MatchModel, private audience: Audience, private bus: Bus, private ipOf: (req: IncomingMessage) => string, private isReady: () => boolean) {
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });
    audience.sockets = () => this.fans.size;
    this.timers.push(setInterval(() => this.heartbeat(), PING_MS), setInterval(() => this.countViewers(), 3000), setInterval(() => this.sendCheers(), 1000));
  }

  attach(server: Server) {
    server.on('upgrade', (req, socket, head) => {
      socket.on('error', () => socket.destroy());
      let url: URL;
      try { url = new URL(req.url ?? '', 'http://feed'); } catch { socket.destroy(); return; }
      if (url.pathname !== '/ws' && url.pathname !== '/ws/') {
        socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
        return;
      }
      this.wss.handleUpgrade(req, socket, head, (ws) => this.join(ws, req, url.searchParams));
    });
  }

  private join(ws: WebSocket, req: IncomingMessage, query: URLSearchParams) {
    ws.on('error', () => ws.terminate());
    if (query.get('matchId') !== this.model.matchId) return ws.close(4004, 'No such match');
    if (!this.isReady()) return ws.close(1013, 'Starting up, try again in a moment');
    const ip = this.ipOf(req);
    const open = this.perIp.get(ip) ?? 0;
    if (open >= MAX_PER_IP || this.fans.size >= MAX_FANS) return ws.close(4029, 'Too many connections');

    this.audience.touch();
    const fan: Fan = { ip, alive: true, lastSeq: this.model.seq, allowance: MAX_BUFFERED, cheers: 0, messages: 0, window: 0 };
    this.perIp.set(ip, open + 1);
    ws.on('pong', () => { fan.alive = true; });
    ws.on('close', () => {
      if (!this.fans.delete(ws)) return;
      const left = (this.perIp.get(ip) ?? 1) - 1;
      if (left) this.perIp.set(ip, left); else this.perIp.delete(ip);
      this.audience.touch();
    });
    ws.on('message', (raw) => { if (this.flooding(fan)) ws.terminate(); else this.onMessage(fan, String(raw)); });

    // From here to fans.set() nothing may await.
    this.sendTo(ws, { type: 'hello', matchId: this.model.matchId, seq: this.model.seq, viewers: this.audience.viewers() + 1, serverTime: new Date().toISOString() });
    const since = query.get('since');
    if (since !== null && /^-?\d+$/.test(since.trim())) {
      const missed = this.model.ballsSince(Number(since));
      for (const { d, score } of missed) this.sendTo(ws, { type: 'ball', ...d, score, replay: true, sentAt: Date.parse(d.at) });
      this.sendTo(ws, { type: 'replayed', count: missed.length, upTo: this.model.seq });
      // A long replay sits in the socket's buffer for a while on a slow phone; that is not falling behind.
      fan.allowance = MAX_BUFFERED + ws.bufferedAmount;
    }
    this.fans.set(ws, fan);
  }

  private flooding(fan: Fan): boolean {
    const second = Math.floor(Date.now() / 1000);
    if (fan.window !== second) { fan.window = second; fan.messages = 0; fan.cheers = 0; }
    return ++fan.messages > MAX_MESSAGES;
  }

  private onMessage(fan: Fan, raw: string) {
    fan.alive = true;
    let m: { type?: unknown; team?: unknown };
    try { m = JSON.parse(raw); } catch { return; }
    if (m?.type !== 'cheer' || (m.team !== 'GOL' && m.team !== 'KON')) return; // 'ping' needs no answer
    if (++fan.cheers <= 6) this.cheers[m.team as TeamId] += 1;
  }

  private sendTo(ws: WebSocket, message: ServerMessage) { ws.send(JSON.stringify(message)); }

  broadcast(message: ServerMessage) {
    const text = JSON.stringify(message);
    for (const [ws, fan] of this.fans) {
      if (ws.readyState !== ws.OPEN) continue;
      if (ws.bufferedAmount < 64 * 1024) fan.allowance = MAX_BUFFERED;
      else if (ws.bufferedAmount > fan.allowance) { ws.terminate(); continue; }
      ws.send(text);
    }
  }

  /** Announce a ball and measure how long it took until the last fan's socket had it. */
  broadcastBall(d: Delivery, score: Score, started: number) {
    this.broadcast({ type: 'ball', ...d, score, sentAt: Date.now() });
    if (this.fans.size) this.fanout = [...this.fanout.slice(-499), performance.now() - started];
  }

  fanoutMs() {
    const sorted = [...this.fanout].sort((a, b) => a - b);
    const at = (p: number) => Math.round((sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0) * 100) / 100;
    return { p50: at(0.5), p95: at(0.95), max: at(1) };
  }
  get size() { return this.fans.size; }

  private heartbeat() {
    for (const [ws, fan] of this.fans) {
      if (!fan.alive) { ws.terminate(); continue; }
      fan.alive = false;
      ws.ping();
    }
  }

  private countViewers() {
    this.bus.publish({ kind: 'presence', lastSeen: this.audience.seenAt, viewers: this.fans.size });
    const count = this.audience.viewers();
    if (count === this.model.viewers) return;
    this.model.viewers = count;
    this.broadcast({ type: 'viewers', count });
  }

  hearCheers(GOL: number, KON: number) { this.remoteCheers.GOL += GOL; this.remoteCheers.KON += KON; }
  private sendCheers() {
    const mine = this.cheers;
    if (mine.GOL || mine.KON) this.bus.publish({ kind: 'cheer', ...mine });
    const all = { GOL: mine.GOL + this.remoteCheers.GOL, KON: mine.KON + this.remoteCheers.KON };
    this.cheers = { GOL: 0, KON: 0 };
    this.remoteCheers = { GOL: 0, KON: 0 };
    if (all.GOL || all.KON) this.broadcast({ type: 'cheer', ...all });
  }

  /** Clients reconnect by themselves and ask for what they missed. */
  disconnectAll() { for (const ws of this.fans.keys()) ws.close(1012, 'Please reconnect'); }

  close() {
    this.timers.forEach(clearInterval);
    this.disconnectAll();
    this.wss.close();
    log.info('hub', 'closed');
  }
}

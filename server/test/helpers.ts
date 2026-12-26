import { spawn, type ChildProcess } from 'child_process';
import { randomBytes } from 'crypto';
import { createServer, type Server } from 'http';
import net from 'net';
import path from 'path';
import { Client } from 'pg';
import WebSocket from 'ws';
import type { ServerMessage } from '../src/types';

/** Contract tests talk to a real server process and a real Postgres, exactly as a judge would. */
export const PG = process.env.TEST_PG_URL ?? 'postgresql://krik@127.0.0.1:5544';
export const SECRET = randomBytes(32).toString('hex');
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function sql(database: string, text: string, params: unknown[] = []) {
  const c = new Client({ connectionString: `${PG}/${database}` });
  await c.connect();
  try { return (await c.query(text, params)).rows; } finally { await c.end(); }
}
export async function freshDatabase(name: string) {
  await sql('postgres', `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await sql('postgres', `CREATE DATABASE ${name}`);
  return `${PG}/${name}`;
}

export interface Running { url: string; ws: string; port: number; child: ChildProcess; log: () => string; stop: (signal?: NodeJS.Signals) => Promise<number | null> }
let nextPort = 4600 + Math.floor(Math.random() * 300);

export async function startServer(env: Record<string, string>, waitReady = true): Promise<Running> {
  const port = nextPort++;
  const root = path.join(__dirname, '..');
  let out = '';
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: root,
    env: { PATH: process.env.PATH!, HOME: process.env.HOME ?? '/tmp', PORT: String(port), JWT_SECRET: SECRET, REDIS_URL: '', ANTHROPIC_API_KEY: '', WEB_DIR: '/nonexistent', BALL_INTERVAL_MS: '200', ...env },
  });
  child.stdout!.on('data', (d) => { out += d; });
  child.stderr!.on('data', (d) => { out += d; });
  const url = `http://127.0.0.1:${port}`;
  const until = Date.now() + 25_000;
  for (;;) {
    const ok = await fetch(waitReady ? `${url}/api/matches` : `${url}/api/health`).then((r) => r.ok, () => false);
    if (ok) break;
    if (Date.now() > until || child.exitCode !== null) { child.kill('SIGKILL'); throw new Error(`server did not start:\n${out}`); }
    await sleep(100);
  }
  return {
    url, port, ws: `ws://127.0.0.1:${port}/ws`, child, log: () => out,
    stop: (signal = 'SIGTERM') => new Promise((resolve) => {
      if (child.exitCode !== null || child.signalCode) return resolve(child.exitCode);
      child.once('exit', (code) => resolve(code));
      child.kill(signal);
    }),
  };
}

export async function call(base: string, method: string, route: string, opts: { token?: string; body?: unknown; headers?: Record<string, string>; raw?: string } = {}) {
  const res = await fetch(base + route, {
    method,
    headers: { ...(opts.body !== undefined || opts.raw !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}), ...opts.headers },
    body: opts.raw ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text, headers: res.headers };
}

let people = 0;
export async function newFan(base: string, name = 'Test Fan') {
  const r = await call(base, 'POST', '/api/auth/signup', { body: { email: `fan${Date.now()}.${people++}@example.com`, password: 'secret1', name } });
  return { token: r.json.token as string, user: r.json.user };
}
export const login = async (base: string, email: string, password: string) => (await call(base, 'POST', '/api/auth/login', { body: { email, password } })).json.token as string;
export const adminToken = async (base: string) => {
  for (let i = 0; i < 50; i++) { // the test logins are created just after the match opens
    const t = await login(base, 'admin@krikbuzz.test', 'admin-demo-2026');
    if (t) return t;
    await sleep(100);
  }
  throw new Error('no admin login');
};

/** A fan that remembers every message. */
export class Fan {
  messages: ServerMessage[] = [];
  closed: number | null = null;
  constructor(public socket: WebSocket) {
    socket.on('message', (m) => this.messages.push(JSON.parse(String(m))));
    socket.on('close', (code) => { this.closed = code; });
    socket.on('error', () => undefined);
  }
  static open(url: string): Promise<Fan> {
    const f = new Fan(new WebSocket(url));
    return new Promise((resolve) => { f.socket.once('open', () => resolve(f)); f.socket.once('error', () => resolve(f)); });
  }
  get balls() { return this.messages.filter((m) => m.type === 'ball') as Extract<ServerMessage, { type: 'ball' }>[]; }
  get seqs() { return this.balls.map((b) => b.seq); }
  async until(test: (f: Fan) => boolean, ms = 15_000) {
    const end = Date.now() + ms;
    while (!test(this)) { if (Date.now() > end) throw new Error('timed out waiting for messages'); await sleep(10); }
  }
  close() { this.socket.terminate(); }
}

/** Stands in for the LLM. `reply` decides what it says from the prompts it is given. */
export function fakeLlm(reply: (system: string, user: string) => string | { status: number } | { delay: number; text: string }) {
  const calls: { system: string; user: string; body: any }[] = [];
  const server: Server = createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => { raw += d; });
    req.on('end', () => {
      const body = JSON.parse(raw);
      const system = typeof body.system === 'string' ? body.system : '';
      const user = body.messages[0].content as string;
      calls.push({ system, user, body });
      const r = reply(system, user);
      const send = (text: string) => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        id: 'm', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 500, output_tokens: 30 },
      }));
      if (typeof r === 'string') send(r);
      else if ('status' in r) res.writeHead(r.status, { 'Content-Type': 'application/json' }).end(JSON.stringify({ type: 'error', error: { type: 'x', message: 'no' } }));
      else setTimeout(() => send(r.text), r.delay);
    });
  });
  return new Promise<{ url: string; calls: typeof calls; close: () => void }>((resolve) => server.listen(0, '127.0.0.1', () => {
    resolve({ url: `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`, calls, close: () => { server.closeAllConnections(); server.close(); } });
  }));
}

/** A wire to Postgres that can be cut, to play a database outage. */
export function cuttableDatabase(database: string) {
  const target = new URL(PG);
  const open = new Set<net.Socket>();
  let cut = false;
  const server = net.createServer((a) => {
    if (cut) { a.destroy(); return; }
    const b = net.connect(Number(target.port), target.hostname);
    for (const s of [a, b]) { open.add(s); s.on('error', () => undefined); s.on('close', () => { open.delete(s); a.destroy(); b.destroy(); }); }
    a.pipe(b); b.pipe(a);
  });
  return new Promise<{ url: string; cut: () => void; mend: () => void; close: () => void }>((resolve) => server.listen(0, '127.0.0.1', () => {
    resolve({
      url: `postgresql://krik@127.0.0.1:${(server.address() as net.AddressInfo).port}/${database}`,
      cut: () => { cut = true; open.forEach((s) => s.destroy()); }, mend: () => { cut = false; }, close: () => { open.forEach((s) => s.destroy()); server.close(); },
    });
  }));
}

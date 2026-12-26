import { spawn, type ChildProcess } from 'child_process';
import { existsSync, mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Delivery } from '../src/types';
import { Fan, adminToken, call, freshDatabase, newFan, sleep, startServer, type Running } from './helpers';

/** Two servers, one Postgres, one real Redis. */
const REDIS = ['/usr/bin/redis-server', '/usr/local/bin/redis-server', '/opt/homebrew/bin/redis-server'].find(existsSync);
const M = '/api/matches/demo';

describe.skipIf(!REDIS)('two servers', () => {
  const port = 6400 + Math.floor(Math.random() * 200);
  let redis: ChildProcess;
  let a: Running, b: Running;
  const startRedis = async () => {
    redis = spawn(REDIS!, ['--port', String(port), '--save', '', '--dir', mkdtempSync(path.join(tmpdir(), 'redis-'))], { stdio: 'ignore' });
    await sleep(500);
  };
  beforeAll(async () => {
    await startRedis();
    const env = { DATABASE_URL: await freshDatabase('krik_cluster'), REDIS_URL: `redis://127.0.0.1:${port}` };
    a = await startServer(env);
    b = await startServer(env);
    await adminToken(a.url);
  });
  afterAll(async () => { await Promise.all([a?.stop('SIGKILL'), b?.stop('SIGKILL')]); redis?.kill('SIGKILL'); });
  const balls = async (s: Running, since = 0) => (await call(s.url, 'GET', `${M}/balls?since=${since}`)).json.balls as Delivery[];

  it('only one plays, and fans of both see the same balls', async () => {
    expect(a.log()).toContain('this server now plays');
    expect(b.log()).not.toContain('this server now plays');
    const [fa, fb] = await Promise.all([Fan.open(`${a.ws}?matchId=demo`), Fan.open(`${b.ws}?matchId=demo`)]);
    await sleep(3000);
    const shared = fa.seqs.filter((s) => fb.seqs.includes(s));
    expect(shared.length).toBeGreaterThan(8);
    expect(fb.seqs).toEqual(fb.seqs.map((_, i) => fb.seqs[0] + i));
    const at = (f: Fan, seq: number) => { const { sentAt, ...ball } = f.balls.find((x) => x.seq === seq)!; return { ...ball, commentary: null, commentarySource: null }; };
    for (const seq of shared) expect(at(fa, seq)).toEqual(at(fb, seq));
    expect((await call(b.url, 'GET', '/api/status')).json.bus).toBe('redis');
    fa.close(); fb.close();
  });

  it('chat, predictions, logins and rate limits are shared', async () => {
    const fan = await newFan(a.url, 'Everywhere');
    const fb = await Fan.open(`${b.ws}?matchId=demo`);
    expect((await call(a.url, 'POST', `${M}/chat`, { token: fan.token, body: { text: 'hello from the first server' } })).status).toBe(201);
    await fb.until((f) => f.messages.some((m) => m.type === 'chat' && m.message.name === 'Everywhere'), 2000);
    const body = { innings: 2, over: 19, bucket: '0-5' };
    const race = await Promise.all([a, b, a, b].map((s) => call(s.url, 'POST', `${M}/predictions`, { token: fan.token, body })));
    expect(race.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await call([b, a][i % 2].url, 'POST', `${M}/chat`, { token: fan.token, body: { text: `n ${i}` } })).status);
    expect(codes).toEqual([201, 201, 201, 201, 429]); // one of the five was already used on the first server
    await sleep(300);
    for (const s of [a, b]) expect((await call(s.url, 'GET', `${M}/leaderboard`)).json.leaderboard.find((r: any) => r.name === 'Everywhere')).toMatchObject({ predictions: 1 });
    fb.close();
  });

  it('an admin on the follower can bowl a ball', async () => {
    const r = await call(b.url, 'POST', `${M}/simulate`, { token: await adminToken(b.url), body: { outcome: 'six' } });
    expect([r.status, r.json.ball?.runs]).toEqual([200, 6]);
  });

  it('losing Redis only delays the follower: it catches up with no gap', async () => {
    const fa = await Fan.open(`${a.ws}?matchId=demo`);
    const fb = await Fan.open(`${b.ws}?matchId=demo`);
    await sleep(500);
    redis.kill('SIGKILL');
    await sleep(2500);
    expect(fa.balls.length).toBeGreaterThan(8); // the leader's own fans notice nothing
    await startRedis();
    await fb.until((f) => f.seqs.at(-1)! > fa.seqs.at(-1)! - 2 && f.seqs.length > 12, 15_000);
    expect(fb.seqs).toEqual(fb.seqs.map((_, i) => fb.seqs[0] + i));
    fa.close(); fb.close();
  });

  it('when the leader dies the other takes over', async () => {
    const before = (await balls(b)).at(-1)!.seq;
    const fan = await Fan.open(`${b.ws}?matchId=demo`);
    await a.stop('SIGKILL');
    await fan.until((f) => b.log().includes('this server now plays') && f.balls.length > 5, 15_000);
    expect(fan.seqs).toEqual([...fan.seqs].sort((x, y) => x - y));
    expect(fan.seqs.at(-1)!).toBeGreaterThan(before);
    fan.close();
  });
});

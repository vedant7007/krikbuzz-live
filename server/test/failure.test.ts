import { afterEach, describe, expect, it } from 'vitest';
import type { Delivery } from '../src/types';
import { Fan, PG, adminToken, call, cuttableDatabase, fakeLlm, freshDatabase, newFan, sleep, sql, startServer, type Running } from './helpers';

/** What happens on a bad day: crashes, a lost database, a replaced server, a slow or lying LLM. */
const running: { stop: (s?: NodeJS.Signals) => Promise<unknown> }[] = [];
const start = async (env: Record<string, string>, ready = true) => { const s = await startServer(env, ready); running.push(s); return s; };
afterEach(async () => { await Promise.all(running.splice(0).map((s) => s.stop('SIGKILL'))); });
const M = '/api/matches/demo';
const balls = async (s: Running, since = 0) => (await call(s.url, 'GET', `${M}/balls?since=${since}`)).json.balls as Delivery[];
const status = async (s: Running) => (await call(s.url, 'GET', '/api/status')).json;

describe('restarts', () => {
  it('a clean restart carries on the same game with no gap in seq', async () => {
    const DATABASE_URL = await freshDatabase('krik_restart');
    const a = await start({ DATABASE_URL });
    await sleep(2500);
    expect(await a.stop('SIGTERM')).toBe(0);
    const [{ last }] = await sql('krik_restart', 'SELECT max(seq)::int AS last FROM deliveries');
    const b = await start({ DATABASE_URL });
    await sleep(1500);
    const all = await balls(b);
    expect(all.map((d) => d.seq)).toEqual(all.map((_, i) => i + 1));
    expect(all.at(-1)!.seq).toBeGreaterThan(last);
    expect(all.find((d) => d.seq === last + 1)!.game).toBe(1);
  });

  it('after a crash with unsaved balls seq only moves forward', async () => {
    const DATABASE_URL = await freshDatabase('krik_crash');
    const a = await start({ DATABASE_URL, IDLE_AFTER_MS: '300', IDLE_FLUSH_MS: '600000' });
    const fan = await Fan.open(`${a.ws}?matchId=demo`);
    await fan.until((f) => f.balls.length > 3);
    fan.close();
    await sleep(2500); // nobody is watching now: these balls stay in memory
    const served = (await balls(a)).at(-1)!.seq;
    await a.stop('SIGKILL');
    const b = await start({ DATABASE_URL });
    await sleep(800);
    const after = await balls(b);
    const first = after.findIndex((d, i) => i > 0 && d.seq > after[i - 1].seq + 1);
    expect(after.at(-1)!.seq).toBeGreaterThan(served);
    if (first > 0) expect(after[first].seq).toBeGreaterThan(served);
  });

  it('a new server takes over from one still running, and the old one stops writing', async () => {
    const DATABASE_URL = await freshDatabase('krik_deploy');
    const a = await start({ DATABASE_URL });
    await sleep(1200);
    const b = await start({ DATABASE_URL });
    await sleep(1500);
    const seen = (await balls(a)).at(-1)!.seq;
    expect(a.log()).toContain('another server has taken over');
    expect((await call(a.url, 'GET', M)).status).toBe(200); // still showing the match to whoever is connected
    await a.stop('SIGTERM');
    await sleep(500);
    const mine = await balls(b);
    expect(mine.at(-1)!.seq).toBeGreaterThan(seen);
    const c = await start({ DATABASE_URL }); // what was stored replays cleanly
    expect(c.log()).not.toContain('cannot be replayed');
  });
});

describe('idle mode', () => {
  it('holds writes while nobody is there and saves the moment somebody is', async () => {
    const DATABASE_URL = await freshDatabase('krik_idle');
    const s = await start({ DATABASE_URL, IDLE_AFTER_MS: '400', IDLE_FLUSH_MS: '600000' });
    await sleep(1500);
    const count = async () => (await sql('krik_idle', 'SELECT count(*)::int AS n FROM deliveries'))[0].n as number;
    const before = await count();
    for (let i = 0; i < 8; i++) { await call(s.url, 'GET', '/api/health'); await sleep(200); } // health checks are not an audience
    expect(await count()).toBe(before);
    const fan = await Fan.open(`${s.ws}?matchId=demo&since=0`);
    await fan.until((f) => f.messages.some((m) => m.type === 'replayed'));
    await sleep(300);
    expect(await count()).toBeGreaterThan(before + 5);
    expect(fan.seqs).toEqual(fan.seqs.map((_, i) => i + 1));
    fan.close();
  });
  it('flushes in batches while idle', async () => {
    const DATABASE_URL = await freshDatabase('krik_batches');
    await start({ DATABASE_URL, IDLE_AFTER_MS: '200', IDLE_FLUSH_MS: '1000' });
    await sleep(3500);
    expect((await sql('krik_batches', 'SELECT count(*)::int AS n FROM deliveries'))[0].n).toBeGreaterThan(5);
  });
});

describe('database outage', () => {
  it('the feed never stops, and everything is saved afterwards', async () => {
    await freshDatabase('krik_outage');
    const wire = await cuttableDatabase('krik_outage');
    const s = await start({ DATABASE_URL: wire.url });
    const fan = await newFan(s.url);
    const listener = await Fan.open(`${s.ws}?matchId=demo`);
    await sleep(600);
    wire.cut();
    await sleep(3000);
    const during = await status(s);
    expect(during.storage.pendingWrites).toBeGreaterThan(5);
    expect((await call(s.url, 'POST', `${M}/chat`, { token: fan.token, body: { text: 'still here' } })).status).toBe(201);
    expect((await call(s.url, 'POST', `${M}/predictions`, { token: fan.token, body: { innings: 2, over: 19, bucket: '6-10' } })).status).toBe(201);
    expect((await call(s.url, 'POST', `${M}/predictions`, { token: fan.token, body: { innings: 2, over: 19, bucket: '6-10' } })).status).toBe(409);
    expect((await call(s.url, 'POST', '/api/auth/login', { body: { email: 'fan@krikbuzz.test', password: 'fan-demo-2026' } })).status).toBe(503);
    wire.mend();
    for (let i = 0; i < 100 && (await status(s)).storage.pendingWrites > 1; i++) await sleep(200);
    expect(listener.seqs).toEqual(listener.seqs.map((_, i) => listener.seqs[0] + i)); // not one ball missing
    const last = listener.seqs.at(-1)!;
    await sleep(500);
    const rows = await sql('krik_outage', 'SELECT seq FROM deliveries WHERE seq <= $1 ORDER BY seq', [last]);
    expect(rows.map((r) => r.seq)).toEqual(rows.map((_, i) => i + 1));
    expect(rows).toHaveLength(last);
    expect((await sql('krik_outage', "SELECT count(*)::int AS n FROM chat_messages WHERE text = 'still here'"))[0].n).toBe(1);
    expect((await sql('krik_outage', 'SELECT count(*)::int AS n FROM predictions'))[0].n).toBe(1);
    listener.close();
    wire.close();
  }, 60_000);

  it('starts without a database, then moves to it when it appears', async () => {
    await freshDatabase('krik_late');
    const wire = await cuttableDatabase('krik_late');
    wire.cut();
    const s = await start({ DATABASE_URL: wire.url }, false);
    expect((await call(s.url, 'GET', '/api/health')).status).toBe(200);
    expect((await call(s.url, 'GET', '/api/matches')).status).toBe(503);
    for (let i = 0; i < 100 && (await call(s.url, 'GET', '/api/matches')).status !== 200; i++) await sleep(200);
    await sleep(1000);
    const early = (await balls(s)).at(-1)!.seq;
    wire.mend();
    for (let i = 0; i < 200 && !/playing from game 1, next seq \d+[\s\S]*playing from game 1/.test(s.log()); i++) await sleep(200);
    await sleep(1500);
    expect((await balls(s)).at(-1)!.seq).toBeGreaterThan(early);
    expect((await sql('krik_late', 'SELECT count(*)::int AS n FROM deliveries'))[0].n).toBeGreaterThan(0);
    await adminToken(s.url);
    wire.close();
  }, 90_000);
});

describe('moving from the first version of the database', () => {
  it('keeps the users and their passwords, and puts the old tables aside', async () => {
    const DATABASE_URL = await freshDatabase('krik_old');
    await sql('krik_old', `
      CREATE TABLE users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email varchar(255) UNIQUE NOT NULL, password_hash varchar(255) NOT NULL, name varchar(100) NOT NULL,
        role varchar(10) DEFAULT 'fan' CHECK (role IN ('fan','admin')), created_at timestamptz DEFAULT now());
      CREATE TABLE matches (id varchar(50) PRIMARY KEY, team1 varchar(100) NOT NULL);
      CREATE TABLE balls (id serial PRIMARY KEY, match_id varchar(50) REFERENCES matches(id) ON DELETE CASCADE, seq integer NOT NULL, UNIQUE(match_id, seq));
      CREATE TABLE predictions (id serial PRIMARY KEY, match_id varchar(50) REFERENCES matches(id), user_id uuid REFERENCES users(id), innings int, over_number int, UNIQUE(match_id, user_id, innings, over_number));
      CREATE TABLE chat_messages (id serial PRIMARY KEY, match_id varchar(50) REFERENCES matches(id), user_id uuid REFERENCES users(id), user_name varchar(100) NOT NULL, text text NOT NULL);
      CREATE TABLE push_subscriptions (id serial PRIMARY KEY, user_id uuid REFERENCES users(id), subscription jsonb NOT NULL);
      INSERT INTO matches VALUES ('demo', 'Old');
      INSERT INTO balls (match_id, seq) VALUES ('demo', 1);`);
    const { hashSync } = await import('@node-rs/bcrypt');
    await sql('krik_old', 'INSERT INTO users (email, password_hash, name) VALUES ($1, $2, $3)', ['old@example.com', hashSync('old-password', 12), 'Old Fan']);
    for (let run = 0; run < 2; run++) { // the second start must find nothing to do
      const s = await start({ DATABASE_URL });
      expect((await call(s.url, 'POST', '/api/auth/login', { body: { email: 'old@example.com', password: 'old-password' } })).status).toBe(200);
      await s.stop();
    }
    expect((await sql('krik_old', 'SELECT count(*)::int AS n FROM legacy_balls'))[0].n).toBe(1);
    expect((await sql('krik_old', 'SELECT id FROM schema_migrations ORDER BY id')).map((r) => r.id)).toEqual([1, 2, 3]);
  });
});

describe('with an LLM', () => {
  const quiet = { ANTHROPIC_API_KEY: 'test-key' };
  it('uses it for commentary, chat, questions and summaries, and checks what it says', async () => {
    const llm = await fakeLlm((system, user) => {
      if (system.includes('You get one ball as JSON')) {
        const k = JSON.parse(user);
        const s = (n: string) => n.split(' ').slice(1).join(' ');
        // Every third ball it lies about the score.
        return Number(k.over.split('.')[1]) % 3 === 0 ? `${s(k.batter)} moves on to 987 with a glorious stroke.` : k.wicket ? `${s(k.wicket.batter)} is gone, and ${s(k.bowler)} enjoys that one.` : `${s(k.bowler)} runs in again and ${s(k.batter)} is equal to it.`;
      }
      if (system.includes('moderate')) return user.includes('sneaky') ? 'BLOCK' : 'SAFE';
      if (system.includes('answer fans')) return user.includes('QUESTION (JSON string): "Tell me something grand') ? 'Rehan Qureshi once made 5555 runs.' : user.includes('mood in the camp') ? 'CANNOT' : 'The Comets and the Tides are playing at the Deccan Oval.';
      return 'One\nTwo';
    });
    const s = await start({ DATABASE_URL: await freshDatabase('krik_llm'), ANTHROPIC_BASE_URL: llm.url, ...quiet });
    const f = await Fan.open(`${s.ws}?matchId=demo`);
    await sleep(4000);
    const lines = f.messages.filter((m) => m.type === 'commentary') as { source: string; text: string }[];
    expect(lines.some((l) => l.source === 'ai')).toBe(true);
    expect(lines.some((l) => l.source === 'template')).toBe(true);
    expect(lines.every((l) => !l.text.includes('987'))).toBe(true);
    const all = await balls(s);
    expect(all.slice(0, -3).every((d) => d.commentary)).toBe(true);
    const fan = await newFan(s.url);
    const chat = (text: string) => call(s.url, 'POST', `${M}/chat`, { token: fan.token, body: { text } });
    expect((await chat('a perfectly fine message')).status).toBe(201);
    expect((await chat('something sneaky')).status).toBe(422);
    const ask = async (question: string) => (await call(s.url, 'POST', `${M}/ask`, { token: fan.token, body: { question } })).json;
    expect((await ask('Give me a feel for this contest please')).source).toBe('ai');
    expect((await ask('Tell me something grand about Qureshi')).source).toBe('refusal');
    expect((await ask('What is the mood in the camp?')).source).toBe('refusal');
    const st = await status(s);
    expect(st.ai).toMatchObject({ enabled: true, model: 'claude-haiku-5-5' });
    expect(st.ai.callsToday).toBeGreaterThan(5);
    expect(st.ai.budgetUsedPct).toBeGreaterThan(0);
    expect(llm.calls[0].body).toMatchObject({ model: 'claude-haiku-5-5', thinking: { type: 'disabled' } });
    f.close();
    llm.close();
  });

  it('a slow LLM never holds up a ball', async () => {
    const llm = await fakeLlm(() => ({ delay: 60_000, text: 'late' }));
    const s = await start({ DATABASE_URL: await freshDatabase('krik_slow'), ANTHROPIC_BASE_URL: llm.url, ...quiet });
    const f = await Fan.open(`${s.ws}?matchId=demo`);
    const times: number[] = [];
    f.socket.on('message', (m) => { if (JSON.parse(String(m)).type === 'ball') times.push(Date.now()); });
    await sleep(5000);
    const gaps = times.slice(1).map((t, i) => t - times[i]);
    expect(Math.max(...gaps)).toBeLessThan(600);
    const settled = (await balls(s)).filter((d) => Date.now() - Date.parse(d.at) > 3000);
    expect(settled.length).toBeGreaterThan(3);
    expect(settled.every((d) => d.commentarySource === 'template')).toBe(true);
    f.close();
    llm.close();
  });

  it('stops at the budget and stops trying a key that is refused', async () => {
    const llm = await fakeLlm(() => 'SAFE');
    const s = await start({ DATABASE_URL: await freshDatabase('krik_budget'), ANTHROPIC_BASE_URL: llm.url, AI_DAILY_BUDGET_USD: '0.0008', ...quiet });
    const f = await Fan.open(`${s.ws}?matchId=demo`);
    await sleep(4000);
    const used = llm.calls.length;
    await sleep(1500);
    expect(llm.calls.length).toBe(used); // 65 millionths of a dollar a call: about nine calls, then silence
    expect(used).toBeLessThan(13);
    f.close();
    llm.close();

    const no = await fakeLlm(() => ({ status: 401 }));
    const s2 = await start({ DATABASE_URL: await freshDatabase('krik_badkey'), ANTHROPIC_BASE_URL: no.url, ...quiet });
    const f2 = await Fan.open(`${s2.ws}?matchId=demo`);
    await sleep(2500);
    expect(no.calls.length).toBeLessThanOrEqual(2);
    expect((await status(s2)).ai.enabled).toBe(false);
    expect((await balls(s2)).at(-1)!.commentary).toBeTruthy();
    f2.close();
    no.close();
  });
});

it('production refuses to start without a real secret', async () => {
  await expect(startServer({ DATABASE_URL: `${PG}/postgres`, NODE_ENV: 'production', JWT_SECRET: 'short' })).rejects.toThrow(/JWT_SECRET/);
});

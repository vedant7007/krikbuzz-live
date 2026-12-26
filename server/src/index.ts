import { createServer } from 'http';
import { randomUUID } from 'crypto';
import { config, MATCH_ID } from './config';
import { log } from './log';
import { createDb } from './store/db';
import { migrate } from './store/migrate';
import { FeedStore } from './store/feed-store';
import { MatchModel } from './model';
import { Audience } from './audience';
import { MemoryBus, RedisBus } from './bus';
import { Hub } from './hub';
import { Feed } from './feed';
import { Leadership } from './cluster';
import { RateLimiter } from './limits';
import { Users } from './users';
import { AiClient } from './ai/client';
import { Commentator } from './ai/commentary';
import { Moderator } from './ai/moderation';
import { Asker } from './ai/ask';
import { Push } from './push';
import { KEEP_ALIVE_HEADER, createHttp, type App } from './app';
import { ipOf } from './http';

// Last line of defence: log and carry on. A stray rejection must never stop the match.
process.on('unhandledRejection', (err) => log.error('process', 'unhandled rejection', err));
process.on('uncaughtException', (err) => log.error('process', 'uncaught exception', err));

const me = randomUUID();
const db = createDb();
const model = new MatchModel(MATCH_ID);
const store = new FeedStore(db, MATCH_ID, me);
const audience = new Audience(config.idleAfterMs);
const bus = config.redisUrl ? new RedisBus(config.redisUrl, MATCH_ID, me) : new MemoryBus();
const ai = new AiClient(db);
const commentator = new Commentator(ai, audience);
const push = new Push(db);
const hub: Hub = new Hub(model, audience, bus, ipOf, () => app.ready);
const feed = new Feed(model, store, hub, bus, audience, commentator);
const app: App = {
  db, model, store, audience, bus, hub, feed, ai, commentator, push, limits: new RateLimiter(bus.redis), users: new Users(db),
  moderator: new Moderator(ai), asker: new Asker(ai, model), ready: false,
};
audience.onWake = () => { void store.flush(); };        // a fan is here: save what was played while nobody watched
commentator.onWicket = (d, facts) => push.wicket(d, facts);

const leadership = new Leadership(async () => {
  const { last, stored } = await store.takeOver(model.seq);
  if (stored > model.seq) model.load(await store.load(), last);
  else model.balls.filter((b) => b.d.game === model.state.game).forEach((b) => store.add(b.d)); // in case the old leader never saved them
  feed.lead(last);
}, () => feed.stop());

const server = createServer(createHttp(app));
server.requestTimeout = 20_000;   // nobody needs longer than this to send 16 kB
server.keepAliveTimeout = 65_000; // longer than the proxy in front keeps idle connections
server.on('error', (err) => { log.error('http', 'cannot listen', err); process.exit(1); });
hub.attach(server);

/** Everything that needs the database, in as few round trips as possible: the page waits for this. */
async function openMatch() {
  await migrate(db);
  if (!config.redisUrl) {
    await feed.stop();
    const { last } = await store.takeOver(model.seq);
    model.load(await store.load(), last);
    app.ready = true;
    feed.lead(last);
    return;
  }
  feed.reload = async () => model.load(await store.load(), 0);
  await bus.listen((event, from) => feed.hear(event, from));
  await feed.reload();
  app.ready = true;
  store.onFenced = () => void feed.stop();
  await leadership.start();
}

/** If the database cannot be reached at all, the match still starts, in memory, and moves over when it returns. */
async function start() {
  server.listen(config.port, () => log.info('http', `listening on ${config.port}`));
  let inMemory = false;
  for (let attempt = 1; ; attempt++) {
    try {
      await openMatch();
      if (inMemory) hub.disconnectAll(); // fans were watching a stand-in game; have them load the real one
      break;
    } catch (err) {
      log.error('start', `could not open the match (attempt ${attempt})`, err);
      if (attempt >= 3 && !inMemory && !config.redisUrl) {
        inMemory = true;
        // One per second since a fixed day grows faster than one per ball, so it is ahead of every number used before.
        model.state = { ...model.state, seq: Math.floor((Date.now() - Date.UTC(2026, 11, 1)) / 1000) };
        app.ready = true;
        feed.lead(model.seq);
      }
      await new Promise((r) => setTimeout(r, Math.min(30_000, 1000 * 2 ** attempt)));
    }
  }
  await retry('test logins', () => app.users.seed());
  await retry('alerts', () => push.load());
  await ai.sync();
}

async function retry(what: string, work: () => Promise<void>) {
  for (let i = 0; i < 20; i++) {
    try { return await work(); } catch (err) { log.warn('start', `${what} not ready`, err); }
    await new Promise((r) => setTimeout(r, 15_000));
  }
}

const timers = [setInterval(() => { if (ai.hasUnsaved) void ai.sync(); }, 60_000)];
if (config.redisUrl) timers.push(setInterval(() => { if (feed.leading && audience.present()) void push.refresh().catch(() => undefined); }, 60_000));
if (config.externalUrl && config.keepAlive) {
  // The free host puts a server to sleep after 15 quiet minutes. Asking for our own health check keeps it awake.
  timers.push(setInterval(() => {
    fetch(`${config.externalUrl}/api/health`, { headers: { [KEEP_ALIVE_HEADER]: '1' }, signal: AbortSignal.timeout(20_000) }).catch((err) => log.warn('keepalive', 'no answer', err));
  }, 10 * 60_000));
}

let stopping = false;
async function stop(signal: string) {
  if (stopping) return;
  stopping = true;
  log.info('process', `${signal}: saving and stopping`);
  setTimeout(() => process.exit(1), 10_000).unref();
  timers.forEach(clearInterval);
  await feed.stop();
  await store.flush(true);
  await store.release().catch(() => undefined);
  if (ai.hasUnsaved) await ai.sync();
  await leadership.stop();
  hub.close();
  await bus.close();
  server.close();
  await db.close().catch(() => undefined);
  process.exit(0);
}
process.on('SIGTERM', () => void stop('SIGTERM'));
process.on('SIGINT', () => void stop('SIGINT'));

void start();

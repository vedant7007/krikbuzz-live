import { randomUUID } from 'crypto';
import { performance } from 'perf_hooks';
import type { Delivery, ServerMessage } from './types';
import type { MatchModel } from './model';
import type { FeedStore } from './store/feed-store';
import type { Hub } from './hub';
import type { Bus, BusEvent } from './bus';
import type { Audience } from './audience';
import { applyDelivery, current, startGame } from './engine/reducer';
import { nextDelivery, type Forced } from './engine/generator';
import { bucketOf, bucketPoints } from './predictions';
import { within } from './store/db';
import { config } from './config';
import { log } from './log';

/** What the feed needs from the parts that decorate it. None of them may slow a ball down. */
export interface Extras {
  /** A ready-made line, or null when the LLM will be asked and the line follows later. */
  lineNow(after: MatchModel['state'], d: Delivery): string | null;
  lineLater(after: MatchModel['state'], d: Delivery): Promise<{ text: string; source: 'ai' | 'template' }>;
  summary(after: MatchModel['state'], innings: 1 | 2): Promise<{ highlights: string[]; source: 'ai' | 'template' }>;
  wicket(d: Delivery, after: MatchModel['state']): void;
}

const PERSIST_LIMIT_MS = 600;

/**
 * Plays the match. One ball at a time: decide, save, announce, then commentary.
 *
 * The ball is decided and saved a little before it is due, then announced exactly on the beat,
 * so a slow database never shows up as an uneven feed. If saving takes too long the ball is
 * announced anyway and stays queued.
 */
export class Feed {
  leading = false;
  private seq = 0;
  private nextAt = 0;
  private timer: NodeJS.Timeout | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private failures = 0;
  private waiting = new Map<string, (d?: Delivery) => void>(); // answers expected from the leader

  constructor(
    private model: MatchModel, private store: FeedStore, private hub: Hub, private bus: Bus,
    private audience: Audience, private extras: Extras, private rng: () => number = Math.random,
  ) {}

  lead(lastSeq: number) {
    this.seq = lastSeq;
    this.leading = true;
    this.settleMissed();
    this.nextAt = Date.now() + Math.min(1000, config.ballIntervalMs);
    this.schedule();
    log.info('feed', `playing from game ${this.model.state.game}, next seq ${lastSeq + 1}`);
  }

  stop() {
    this.leading = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    return this.queue;
  }

  /** Beats are counted from the previous beat, not from when the work ended, so the feed does not drift. */
  private schedule() {
    const early = Math.min(PERSIST_LIMIT_MS, config.ballIntervalMs / 3);
    this.timer = setTimeout(() => {
      const beat = this.nextAt;
      void this.enqueue(() => this.bowl(beat)).catch(() => undefined).then(() => {
        this.nextAt = Math.max(beat + config.ballIntervalMs, Date.now() + early);
        if (this.leading) this.schedule();
      });
    }, Math.max(0, this.nextAt - early - Date.now()));
  }

  /** One ball at a time, whoever asked for it. */
  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.queue.then(work);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async bowl(beat: number | null, forced?: Forced): Promise<Delivery> {
    if (!this.leading) throw new Error('not the leader');
    const m = this.model;
    try {
      const d: Delivery = {
        ...nextDelivery(m.state, this.rng, forced), seq: this.seq + 1, matchId: m.matchId,
        commentary: null, commentarySource: null, at: new Date(beat ?? Date.now()).toISOString(),
      };
      const after = applyDelivery(m.state, d); // throws here, before anything is saved, if the ball is impossible
      this.seq = d.seq;
      m.bowling = { game: d.game, innings: d.innings, over: d.over }; // predictions for this over close now
      const line = this.extras.lineNow(after, d);
      if (line) { d.commentary = line; d.commentarySource = 'template'; }

      this.store.add(d);
      if (this.audience.present()) await within(PERSIST_LIMIT_MS, this.store.flush());
      else if (Date.now() - Date.parse(this.store.lastFlushAt ?? new Date(this.startedAt).toISOString()) > config.idleFlushMs) void this.store.flush();
      const wait = beat === null ? 0 : beat - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));

      if (d.game !== m.state.game) {
        m.book.forget(d.game - 1);
        this.emit({ type: 'game_start', game: d.game, battingFirst: d.battingTeam });
      }
      this.announce(d);
      this.bus.publish({ kind: 'ball', d });
      this.afterBall(d);
      if (!line) {
        void this.extras.lineLater(after, d).then(({ text, source }) => {
          this.emit({ type: 'commentary', ballSeq: d.seq, text, source });
          this.store.commentaryAdded(d);
        }).catch((err) => log.error('feed', 'commentary failed', err));
      }
      this.failures = 0;
      return d;
    } catch (err) {
      m.bowling = null;
      this.failures += 1;
      log.error('feed', `ball failed (${this.failures} in a row)`, err);
      if (this.failures >= 3 && this.leading) {
        m.state = startGame(m.state.game + 1, undefined, m.state.seq); // the show goes on with a fresh game
        this.failures = 0;
      }
      throw err;
    }
  }
  private startedAt = Date.now();

  private announce(d: Delivery) {
    const started = performance.now();
    const score = this.model.addBall(d);
    this.hub.broadcastBall(d, score, started);
  }

  /** Everything that follows from a ball: settled overs, end of innings, result, wicket alerts. */
  private afterBall(d: Delivery) {
    const { state, book } = this.model;
    const inn = current(state);
    if (inn.done || (d.legal && inn.legalBalls % 6 === 0)) this.settle(d.game, d.innings, d.over, inn.overs[inn.overs.length - 1].runs);
    if (d.wicket) this.extras.wicket(d, state);
    if (!inn.done) return;

    this.store.voidOvers(d.game, d.innings, d.over + 1);
    book.voidFrom(d.game, d.innings, d.over + 1);
    this.emit({ type: 'innings_end', game: d.game, innings: d.innings, target: d.innings === 1 ? inn.runs + 1 : null });
    if (state.result) {
      this.store.saveGame(state.result);
      this.emit({ type: 'game_end', result: state.result });
    }
    void this.extras.summary(state, d.innings).then((s) => {
      const summary = { game: d.game, innings: d.innings, ...s };
      this.store.saveSummary(summary);
      this.emit({ type: 'innings_summary', ...summary });
    }).catch((err) => log.error('feed', 'summary failed', err));
  }

  private settle(game: number, innings: 1 | 2, over: number, runs: number) {
    this.store.settleOver(game, innings, over, runs, bucketPoints(runs));
    this.model.book.settle(game, innings, over, runs);
    this.emit({ type: 'over_settled', game, innings, over, runs, bucket: bucketOf(runs), leaderboard: this.model.book.leaderboard() });
  }

  /** After a restart: overs that finished while their predictions were still open. */
  private settleMissed() {
    const { model, store } = this;
    const last = model.balls[model.balls.length - 1]?.d;
    if (!last) return;
    for (const o of model.book.open()) {
      const later = (d: Delivery) => d.game > o.game || (d.game === o.game && (d.innings > o.innings || (d.innings === o.innings && d.over > o.over)));
      const inningsOver = last.game > o.game || (last.game === o.game && (last.innings > o.innings || (last.innings === o.innings && current(model.state).done)));
      const bowled = model.balls.filter(({ d }) => d.game === o.game && d.innings === o.innings && d.over === o.over).map((b) => b.d);
      const finished = later(last) || inningsOver || bowled.filter((d) => d.legal).length === 6;
      if (bowled.length && finished) {
        const runs = bowled.reduce((n, d) => n + d.totalRuns, 0);
        store.settleOver(o.game, o.innings, o.over, runs, bucketPoints(runs));
        model.book.settle(o.game, o.innings, o.over, runs);
      } else if (!bowled.length && inningsOver) {
        store.voidOvers(o.game, o.innings, o.over);
        model.book.voidFrom(o.game, o.innings, o.over);
      }
    }
  }

  /** Apply a message here, show it to our fans and pass it to the other servers. */
  emit(message: Exclude<ServerMessage, { type: 'ball' }>) {
    this.receive(message);
    this.bus.publish({ kind: 'message', message });
  }

  private receive(message: Exclude<ServerMessage, { type: 'ball' }>) {
    const m = this.model;
    switch (message.type) {
      case 'commentary': m.addCommentary(message.ballSeq, message.text, message.source); break;
      case 'chat': m.addChat(message.message); break;
      case 'over_settled': m.book.settle(message.game, message.innings, message.over, message.runs); m.touch(); break;
      case 'innings_end': m.book.voidFrom(message.game, message.innings, current(m.state).overs.length); m.touch(); break;
      case 'innings_summary': m.addSummary({ game: message.game, innings: message.innings, highlights: message.highlights, source: message.source }); break;
      case 'game_end': m.addResult(message.result); break;
      default: break;
    }
    this.hub.broadcast(message);
  }

  /** An admin's ball: bowled now, in turn, without moving the regular beat. */
  async simulate(forced?: Forced): Promise<Delivery | null> {
    if (this.leading) return this.enqueue(() => this.bowl(null, forced));
    return (await this.askLeader({ kind: 'please_bowl', id: randomUUID(), forced }, 4000)) ?? null;
  }

  private askLeader(event: Extract<BusEvent, { id: string }>, ms: number): Promise<Delivery | undefined | null> {
    const answer = new Promise<Delivery | undefined>((resolve) => this.waiting.set(event.id, resolve));
    this.bus.publish(event);
    return within(ms, answer).finally(() => this.waiting.delete(event.id));
  }

  // ---- Following: this server does not play, it repeats what the leader announces. ----

  private catchingUp = false;
  private held: Delivery[] = [];
  /** Loads the match again from the database. Set by whoever starts the server. */
  reload: () => Promise<void> = async () => undefined;

  hear(event: BusEvent, from: string) {
    switch (event.kind) {
      case 'ball': if (!this.leading) this.follow(event.d); break;
      case 'message': this.receive(event.message); break;
      case 'prediction': this.model.book.add(event.prediction); this.model.touch(); break;
      case 'presence': this.audience.hear(from, event.lastSeen, event.viewers); break;
      case 'cheer': this.hub.hearCheers(event.GOL, event.KON); break;
      case 'please_flush': if (this.leading) void this.store.flush(true).then(() => this.bus.publish({ kind: 'done', id: event.id })); break;
      case 'please_bowl':
        if (this.leading) void this.simulate(event.forced).then((d) => this.bus.publish({ kind: 'done', id: event.id, d: d ?? undefined }), () => undefined);
        break;
      case 'done': this.waiting.get(event.id)?.(event.d); break;
    }
  }

  private follow(d: Delivery) {
    if (d.seq <= this.model.seq) return;
    if (this.catchingUp) { this.held.push(d); return; }
    if (d.seq === this.model.seq + 1) {
      try { this.announce(d); return; } catch (err) { log.warn('feed', 'a ball did not follow, loading the match again', err); }
    }
    this.held.push(d);
    void this.catchUp();
  }

  /** We missed something. Ask the leader to save, read the log, and give our fans the balls they missed in order. */
  async catchUp() {
    if (this.catchingUp) return;
    this.catchingUp = true;
    try {
      const seen = this.model.seq;
      await this.askLeader({ kind: 'please_flush', id: randomUUID() }, 2000);
      await this.reload();
      if (seen > 0) for (const { d, score } of this.model.ballsSince(seen)) this.hub.broadcastBall(d, score, performance.now());
    } catch (err) {
      log.warn('feed', 'could not catch up, will try at the next ball', err);
    } finally {
      this.catchingUp = false;
    }
    for (const d of this.held.splice(0)) {
      if (d.seq <= this.model.seq) continue;
      try { this.announce(d); } catch { break; } // the next ball starts another attempt
    }
  }
}

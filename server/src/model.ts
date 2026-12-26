import type { ChatMessage, Delivery, GameResult, InningsSummary, MatchState, Score } from './types';
import { applyDelivery, cardOf, current, readyForNext, scoreOf, startGame, type GameState } from './engine/reducer';
import { MATCH_NAME, TEAMS, VENUE } from './engine/teams';
import { PredictionBook } from './predictions';
import type { Loaded } from './store/feed-store';
import { templateLine } from './ai/templates';
import { log } from './log';

/**
 * The read model: everything a request can ask for, held in memory. It only ever changes by
 * applying events, on the server that plays the match and on any follower alike.
 */
export interface Ball { d: Delivery; score: Score }

export class MatchModel {
  state: GameState = startGame(1);
  balls: Ball[] = [];              // this game and the two before it, oldest first
  chat: ChatMessage[] = [];
  games: GameResult[] = [];        // newest first
  summaries: InningsSummary[] = [];
  book = new PredictionBook();
  viewers = 0;
  /** The over of a ball already decided but not yet shown. Predictions for it are closed. */
  bowling: { game: number; innings: 1 | 2; over: number } | null = null;
  private cached: { json: string; key: string } | null = null;
  private changes = 0;

  constructor(readonly matchId: string) {}

  get seq() { return this.state.seq; }

  /** Rebuild by replaying the log. Balls that do not follow the laws mean a damaged log: start afresh after them. */
  load(saved: Loaded, lastSeq: number) {
    this.balls = [];
    this.games = saved.games;
    this.summaries = saved.summaries;
    this.chat = saved.chat;
    this.book.load(saved.predictions, saved.totals);
    const first = saved.deliveries[0];
    let state = first ? startGame(first.game, first.battingTeam) : startGame(1);
    try {
      for (const d of saved.deliveries) {
        state = applyDelivery(state, d);
        if (!d.commentary) { // the server stopped before this ball's line arrived
          d.commentary = templateLine(state, d);
          d.commentarySource = 'template';
        }
        this.balls.push({ d, score: scoreOf(state) });
      }
    } catch (err) {
      const newest = saved.deliveries[saved.deliveries.length - 1];
      log.error('model', `stored game ${newest.game} cannot be replayed, starting game ${newest.game + 1}`, err);
      this.balls = [];
      state = startGame(newest.game + 1);
    }
    this.state = { ...state, seq: Math.max(state.seq, lastSeq) };
    this.touch();
  }

  addBall(d: Delivery): Score {
    this.state = applyDelivery(this.state, d);
    const score = scoreOf(this.state);
    this.balls.push({ d, score });
    if (this.balls[0].d.game < d.game - 2) this.balls = this.balls.filter((b) => b.d.game >= d.game - 2);
    this.bowling = null;
    this.touch();
    return score;
  }

  addCommentary(seq: number, text: string, source: 'ai' | 'template') {
    const at = this.indexAfter(seq - 1);
    const ball = this.balls[at];
    if (ball?.d.seq !== seq) return;
    ball.d.commentary = text;
    ball.d.commentarySource = source;
    this.touch();
  }

  addChat(m: ChatMessage) {
    if (this.chat.some((c) => c.id === m.id)) return;
    this.chat = [...this.chat, m].slice(-50);
    this.touch();
  }

  addResult(r: GameResult) {
    this.games = [r, ...this.games.filter((g) => g.game !== r.game)].slice(0, 50);
    this.touch();
  }

  addSummary(s: InningsSummary) {
    this.summaries = [...this.summaries.filter((x) => x.game >= s.game - 1 && !(x.game === s.game && x.innings === s.innings)), s];
    this.touch();
  }

  touch() { this.changes += 1; }

  private indexAfter(since: number): number {
    let lo = 0, hi = this.balls.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.balls[mid].d.seq > since) hi = mid; else lo = mid + 1;
    }
    return lo;
  }
  ballsSince(since: number): Ball[] { return this.balls.slice(this.indexAfter(since)); }

  /** The first over that can still be predicted, counting a ball already on its way as bowled. */
  nextOpenOver(): { game: number; innings: 1 | 2; over: number } {
    const s = readyForNext(this.state);
    const inn = current(s);
    const open = { game: s.game, innings: inn.innings, over: inn.overs.length };
    const b = this.bowling;
    if (b && (b.game > open.game || (b.game === open.game && (b.innings > open.innings || (b.innings === open.innings && b.over >= open.over))))) {
      return { game: b.game, innings: b.innings, over: b.over + 1 };
    }
    return open;
  }

  info(): MatchState['match'] {
    return { id: this.matchId, name: MATCH_NAME, venue: VENUE, format: 'T20', status: 'live', teams: [TEAMS.GOL, TEAMS.KON] };
  }
  score(): Score { return scoreOf(this.state); }

  snapshot(): MatchState {
    return {
      match: this.info(), game: this.state.game, seq: this.seq, score: this.score(), innings: this.state.innings.map(cardOf),
      deliveries: this.balls.filter((b) => b.d.game === this.state.game).map((b) => b.d),
      chat: this.chat, leaderboard: this.book.leaderboard(), summaries: this.summaries, lastResult: this.games[0] ?? null,
      viewers: this.viewers, serverTime: new Date().toISOString(),
    };
  }

  /** Many fans open the page between two balls; the state is turned into text once for all of them. */
  snapshotJson(): string {
    const key = `${this.changes}|${this.viewers}|${Math.floor(Date.now() / 1000)}`;
    if (this.cached?.key !== key) this.cached = { key, json: JSON.stringify(this.snapshot()) };
    return this.cached.json;
  }
}

import type { ChatMessage, Delivery, GameResult, InningsSummary, Bucket } from '../types';
import { log } from '../log';
import { isOutage, type Db } from './db';

/**
 * The durable log behind the feed. The game is played in memory; this class owns the queue of
 * things Postgres has not seen yet and writes them in as few round trips as possible.
 *
 * Two ideas keep it safe:
 *  - fencing: feed_state.writer names the one server allowed to write. A server that has been
 *    replaced (a deploy, a failover) finds the name changed and its writes do nothing.
 *  - reservation: feed_state.reserved_seq is always ahead of every number already shown to fans,
 *    so even after a crash with unsaved balls the sequence can only move forward.
 */
const RESERVE = 5000;            // about four hours of balls
const MAX_PENDING = 6000;        // enough for a long outage, small enough for 512 MB
const DELIVERY_COLUMNS = ['match_id', 'seq', 'game', 'innings', 'over', 'ball', 'batting_team', 'striker', 'non_striker', 'bowler',
  'runs', 'extras', 'extra_type', 'total_runs', 'legal', 'wicket', 'wicket_type', 'dismissed', 'fielder', 'shot', 'left_handed',
  'speed_kph', 'pitch_x', 'pitch_y', 'angle', 'distance', 'aerial', 'commentary', 'commentary_source', 'at'];

const snake = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const camel = (key: string) => key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
const toRow = (d: Delivery) => Object.fromEntries(Object.entries(d).map(([k, v]) => [snake(k), v]));
const fromRow = (row: Record<string, unknown>) => {
  const d = Object.fromEntries(Object.entries(row).map(([k, v]) => [camel(k), v])) as unknown as Delivery;
  d.at = new Date(d.at).toISOString();
  return d;
};

export interface SavedPrediction {
  userId: string; name: string; game: number; innings: 1 | 2; over: number; bucket: Bucket;
  settled: boolean; points: number | null; overRuns: number | null; at: number;
}
export interface SavedTotal { userId: string; name: string; points: number; predictions: number; exact: number; firstAt: number }
export interface Loaded {
  deliveries: Delivery[]; games: GameResult[]; summaries: InningsSummary[]; chat: ChatMessage[];
  predictions: SavedPrediction[]; totals: SavedTotal[];
}

export class FeedStore {
  private pending = new Map<number, Delivery>();
  private inFlight = new Set<number>();
  private lines = new Map<number, { seq: number; text: string; source: string }>();
  private jobs: { sql: string; params: unknown[] }[] = [];
  private chain: Promise<unknown> = Promise.resolve();
  private failures = 0;
  private retryAt = 0;
  private lastSeq = 0;
  fenced = false;
  lastFlushAt: string | null = null;
  onFenced: () => void = () => undefined;

  constructor(private db: Db, private matchId: string, private me: string) {}

  get pendingWrites() { return this.pending.size + this.lines.size + this.jobs.length; }

  add(d: Delivery) {
    if (this.fenced) return;
    this.pending.set(d.seq, d);
    this.lastSeq = Math.max(this.lastSeq, d.seq);
    if (this.pending.size > MAX_PENDING) this.pending.delete(this.pending.keys().next().value!);
  }

  /** The delivery object already carries its line; a separate update is needed only if the row may have been sent. */
  commentaryAdded(d: Delivery) {
    if (this.fenced || (this.pending.has(d.seq) && !this.inFlight.has(d.seq))) return;
    this.lines.set(d.seq, { seq: d.seq, text: d.commentary!, source: d.commentarySource! });
  }

  /** Anything else that has to reach the database eventually. Must be safe to run twice. */
  job(sql: string, params: unknown[]) {
    if (this.jobs.length < 2000) this.jobs.push({ sql, params });
  }

  saveGame(result: GameResult) {
    this.job('INSERT INTO games (match_id, game, result) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [this.matchId, result.game, JSON.stringify(result)]);
    this.job('DELETE FROM games WHERE match_id = $1 AND game <= $2', [this.matchId, result.game - 50]);
    // Keep the game that is about to start and the two before it.
    this.job('DELETE FROM deliveries WHERE match_id = $1 AND game < $2', [this.matchId, result.game - 1]);
    this.job('DELETE FROM summaries WHERE match_id = $1 AND game < $2', [this.matchId, result.game - 1]);
    this.job('DELETE FROM chat_messages WHERE match_id = $1 AND id < (SELECT id FROM chat_messages WHERE match_id = $1 ORDER BY id DESC OFFSET 500 LIMIT 1)', [this.matchId]);
  }

  saveSummary(s: InningsSummary) {
    this.job('INSERT INTO summaries (match_id, game, innings, highlights, source) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING',
      [this.matchId, s.game, s.innings, JSON.stringify(s.highlights), s.source]);
  }

  /** Scores every open prediction for one over in a single statement. Running it again changes nothing. */
  settleOver(game: number, innings: number, over: number, runs: number, points: Record<Bucket, number>) {
    this.job(`UPDATE predictions SET settled = true, over_runs = $5,
        points = CASE bucket WHEN '0-5' THEN $6::int WHEN '6-10' THEN $7::int ELSE $8::int END
      WHERE match_id = $1 AND game = $2 AND innings = $3 AND over = $4 AND NOT settled`,
    [this.matchId, game, innings, over, runs, points['0-5'], points['6-10'], points['11+']]);
  }

  /** Predictions for overs that were never bowled count for nothing, neither for nor against. */
  voidOvers(game: number, innings: number, fromOver: number) {
    this.job('UPDATE predictions SET settled = true WHERE match_id = $1 AND game = $2 AND innings = $3 AND over >= $4 AND NOT settled',
      [this.matchId, game, innings, fromOver]);
  }

  /** Writes everything queued. Calls run one after another; resolves true once the queue at call time is saved. */
  flush(force = false): Promise<boolean> {
    const run = this.chain.then(() => this.flushOnce(force));
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async flushOnce(force: boolean): Promise<boolean> {
    if (this.fenced) return true;
    if (!force && Date.now() < this.retryAt) return false;
    const rows = [...this.pending.values()];
    const lines = [...this.lines.values()];
    const jobs = [...this.jobs];
    if (!rows.length && !lines.length && !jobs.length) return true;
    try {
      if (rows.length || lines.length) {
        rows.forEach((d) => this.inFlight.add(d.seq));
        const [answer] = await this.db.query<{ mine: number }>(`
          WITH mine AS (
            UPDATE feed_state SET reserved_seq = GREATEST(reserved_seq, $3), updated_at = now()
            WHERE match_id = $1 AND writer = $2 RETURNING 1
          ), balls AS (
            INSERT INTO deliveries (${DELIVERY_COLUMNS.join(', ')})
            SELECT ${DELIVERY_COLUMNS.map((c) => `r.${c}`).join(', ')} FROM json_populate_recordset(null::deliveries, $4::json) r
            WHERE EXISTS (SELECT 1 FROM mine)
            ON CONFLICT DO NOTHING
          ), lines AS (
            UPDATE deliveries d SET commentary = l.text, commentary_source = l.source
            FROM json_to_recordset($5::json) AS l(seq integer, text text, source text)
            WHERE d.match_id = $1 AND d.seq = l.seq AND EXISTS (SELECT 1 FROM mine)
          )
          SELECT count(*)::int AS mine FROM mine`,
        [this.matchId, this.me, this.lastSeq + RESERVE, JSON.stringify(rows.map(toRow)), JSON.stringify(lines)]);
        if (!answer.mine) {
          this.fenced = true;
          this.pending.clear();
          this.lines.clear();
          this.jobs = [];
          log.warn('store', 'another server has taken over writing the feed');
          this.onFenced();
          return true;
        }
        rows.forEach((d) => this.pending.delete(d.seq));
        lines.forEach((l) => { if (this.lines.get(l.seq)?.text === l.text) this.lines.delete(l.seq); });
      }
      for (const job of jobs) {
        try {
          await this.db.query(job.sql, job.params);
        } catch (err) {
          if (isOutage(err)) throw err;
          log.error('store', 'a queued write was rejected and dropped', err);
        }
        this.jobs.shift();
      }
      if (this.failures) log.info('store', 'database is back, queue written');
      this.failures = 0;
      this.retryAt = 0;
      this.lastFlushAt = new Date().toISOString();
      return true;
    } catch (err) {
      this.failures += 1;
      this.retryAt = Date.now() + Math.min(60_000, 1000 * 2 ** Math.min(this.failures, 6));
      if (this.failures <= 3 || this.failures % 20 === 0) log.warn('store', `write failed (${this.failures} in a row), ${this.pendingWrites} waiting`, err);
      return false;
    } finally {
      this.inFlight.clear();
    }
  }

  /** Become the one writer. `last` is the highest number that may have been shown, `stored` the highest saved. */
  async takeOver(floor = 0): Promise<{ last: number; stored: number }> {
    const [row] = await this.db.query<{ reserved_seq: number; last: number }>(`
      INSERT INTO feed_state (match_id, writer, reserved_seq) VALUES ($1, $2, 0)
      ON CONFLICT (match_id) DO UPDATE SET writer = $2, updated_at = now()
      RETURNING reserved_seq, (SELECT COALESCE(max(seq), 0) FROM deliveries WHERE match_id = $1) AS last`, [this.matchId, this.me]);
    // Anything still queued belongs to a stand-in game played without the database, or to a lost term as leader.
    this.pending.clear();
    this.lines.clear();
    this.jobs = [];
    this.failures = 0;
    this.retryAt = 0;
    this.fenced = false;
    this.lastSeq = Math.max(row.reserved_seq, row.last, floor);
    return { last: this.lastSeq, stored: row.last };
  }

  /** On a clean stop nothing is unsaved, so hand back the unused reservation and leave no gap. */
  async release(): Promise<void> {
    if (this.fenced || this.pending.size) return;
    await this.db.query('UPDATE feed_state SET reserved_seq = $3 WHERE match_id = $1 AND writer = $2', [this.matchId, this.me, this.lastSeq]);
  }

  async load(): Promise<Loaded> {
    const id = [this.matchId];
    const recent = 'game >= (SELECT COALESCE(max(game), 0) FROM deliveries WHERE match_id = $1)';
    const [deliveries, games, summaries, chat, predictions, totals] = await Promise.all([
      this.db.query(`SELECT * FROM deliveries WHERE match_id = $1 AND ${recent} - 2 ORDER BY seq`, id),
      this.db.query<{ result: GameResult }>('SELECT result FROM games WHERE match_id = $1 ORDER BY game DESC LIMIT 50', id),
      this.db.query<InningsSummary & { match_id?: string }>(`SELECT game, innings, highlights, source FROM summaries WHERE match_id = $1 AND ${recent} - 1 ORDER BY game, innings`, id),
      this.db.query<{ id: string; user_id: string; name: string; text: string; at: Date }>('SELECT * FROM chat_messages WHERE match_id = $1 ORDER BY id DESC LIMIT 50', id),
      this.db.query<{ user_id: string; name: string; game: number; innings: 1 | 2; over: number; bucket: Bucket; settled: boolean; points: number | null; over_runs: number | null; created_at: Date }>(
        `SELECT p.*, u.name FROM predictions p JOIN users u ON u.id = p.user_id WHERE match_id = $1 AND ${recent} - 1 ORDER BY p.id`, id),
      this.db.query<{ user_id: string; name: string; points: number; predictions: number; exact: number; first_at: Date }>(`
        SELECT p.user_id, u.name, COALESCE(sum(points), 0)::int AS points,
          (count(*) FILTER (WHERE NOT (settled AND points IS NULL)))::int AS predictions,
          (count(*) FILTER (WHERE points = 10))::int AS exact, min(p.created_at) AS first_at
        FROM predictions p JOIN users u ON u.id = p.user_id WHERE match_id = $1 GROUP BY p.user_id, u.name`, id),
    ]);
    return {
      deliveries: deliveries.map(fromRow),
      games: games.map((g) => g.result),
      summaries,
      chat: chat.reverse().map((c) => ({ id: Number(c.id), userId: c.user_id, name: c.name, text: c.text, at: c.at.toISOString() })),
      predictions: predictions.map((p) => ({ userId: p.user_id, name: p.name, game: p.game, innings: p.innings, over: p.over, bucket: p.bucket, settled: p.settled, points: p.points, overRuns: p.over_runs, at: p.created_at.getTime() })),
      totals: totals.map((t) => ({ userId: t.user_id, name: t.name, points: t.points, predictions: t.predictions, exact: t.exact, firstAt: t.first_at.getTime() })),
    };
  }
}

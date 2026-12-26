import type { Bucket, LeaderRow, Prediction } from './types';
import { bucketOf, pointsFor } from './engine/reducer';
import type { SavedPrediction, SavedTotal } from './store/feed-store';

/** Every prediction of the current and previous game, and all-time totals, held in memory. */
type Total = { userId: string; name: string; points: number; predictions: number; exact: number; firstAt: number };
const keyOf = (p: { userId: string; game: number; innings: number; over: number }) => `${p.game}|${p.innings}|${p.over}|${p.userId}`;
const SHOWN = 50;

export class PredictionBook {
  private byKey = new Map<string, SavedPrediction>();
  private totals = new Map<string, Total>();
  private ranked: LeaderRow[] | null = null;

  load(saved: SavedPrediction[], totals: SavedTotal[]) {
    this.byKey = new Map(saved.map((p) => [keyOf(p), p]));
    this.totals = new Map(totals.map((t) => [t.userId, { ...t }]));
    this.ranked = null;
  }

  has(p: { userId: string; game: number; innings: number; over: number }) { return this.byKey.has(keyOf(p)); }

  /** False if this fan already has one for that over. */
  add(p: SavedPrediction): boolean {
    if (this.has(p)) return false;
    this.byKey.set(keyOf(p), p);
    const t = this.totals.get(p.userId) ?? { userId: p.userId, name: p.name, points: 0, predictions: 0, exact: 0, firstAt: p.at };
    t.predictions += 1;
    this.totals.set(p.userId, t);
    this.ranked = null;
    return true;
  }

  /** Takes back a prediction the database refused. */
  remove(p: SavedPrediction) {
    if (!this.byKey.delete(keyOf(p))) return;
    const t = this.totals.get(p.userId)!;
    t.predictions -= 1;
    if (t.predictions === 0 && t.points === 0) this.totals.delete(p.userId);
    this.ranked = null;
  }

  /** Overs that still have open predictions, so a restart can settle what it missed. */
  open(): { game: number; innings: 1 | 2; over: number }[] {
    const overs = new Map<string, { game: number; innings: 1 | 2; over: number }>();
    for (const p of this.byKey.values()) if (!p.settled) overs.set(`${p.game}|${p.innings}|${p.over}`, { game: p.game, innings: p.innings, over: p.over });
    return [...overs.values()];
  }

  settle(game: number, innings: number, over: number, runs: number) {
    for (const p of this.byKey.values()) {
      if (p.settled || p.game !== game || p.innings !== innings || p.over !== over) continue;
      p.settled = true;
      p.overRuns = runs;
      p.points = pointsFor(p.bucket, runs);
      const t = this.totals.get(p.userId)!;
      t.points += p.points;
      if (p.points === 10) t.exact += 1;
    }
    this.ranked = null;
  }

  voidFrom(game: number, innings: number, over: number) {
    for (const p of this.byKey.values()) {
      if (p.settled || p.game !== game || p.innings !== innings || p.over < over) continue;
      p.settled = true;
      this.totals.get(p.userId)!.predictions -= 1;
    }
    this.ranked = null;
  }

  /** Only the running game and the one before it are kept in detail. */
  forget(beforeGame: number) {
    for (const [k, p] of this.byKey) if (p.game < beforeGame && p.settled) this.byKey.delete(k);
  }

  mine(userId: string): Prediction[] {
    return [...this.byKey.values()].filter((p) => p.userId === userId)
      .sort((a, b) => b.game - a.game || b.innings - a.innings || b.over - a.over).map(toWire);
  }

  leaderboard(game?: number): LeaderRow[] {
    if (game === undefined) return (this.ranked ??= rank([...this.totals.values()]));
    const totals = new Map<string, Total>();
    for (const p of this.byKey.values()) {
      if (p.game !== game || (p.settled && p.points === null)) continue;
      const t = totals.get(p.userId) ?? { userId: p.userId, name: p.name, points: 0, predictions: 0, exact: 0, firstAt: p.at };
      t.predictions += 1;
      t.points += p.points ?? 0;
      if (p.points === 10) t.exact += 1;
      totals.set(p.userId, t);
    }
    return rank([...totals.values()]);
  }
}

export const toWire = (p: SavedPrediction): Prediction =>
  ({ game: p.game, innings: p.innings, over: p.over, bucket: p.bucket, settled: p.settled, points: p.points, overRuns: p.overRuns });

/** Most points first; level fans share a rank and are listed by right answers, then by who started first. */
function rank(totals: Total[]): LeaderRow[] {
  const rows = totals.filter((t) => t.predictions > 0 || t.points > 0)
    .sort((a, b) => b.points - a.points || b.exact - a.exact || a.firstAt - b.firstAt);
  let place = 0;
  return rows.slice(0, SHOWN).map((t, i) => {
    if (i === 0 || t.points !== rows[i - 1].points) place = i + 1;
    return { rank: place, userId: t.userId, name: t.name, points: t.points, predictions: t.predictions, exact: t.exact };
  });
}

export const bucketPoints = (runs: number): Record<Bucket, number> =>
  ({ '0-5': pointsFor('0-5', runs), '6-10': pointsFor('6-10', runs), '11+': pointsFor('11+', runs) });
export { bucketOf };

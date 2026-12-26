import type { BatterLine, BowlerLine, Bucket, Delivery, InningsCard, TeamId } from './types';

export const TEAMS: Record<TeamId, { name: string; short: string }> = {
  GOL: { name: 'Golconda Comets', short: 'Comets' },
  KON: { name: 'Konkan Tides', short: 'Tides' },
};
export const otherTeam = (t: TeamId): TeamId => (t === 'GOL' ? 'KON' : 'GOL');

export type Kind = 'dot' | 'run' | 'four' | 'six' | 'wicket' | 'extra';

export function outcome(d: Delivery): { label: string; kind: Kind } {
  if (d.wicket) return { label: 'W', kind: 'wicket' };
  if (d.extraType === 'wide') return { label: d.extras > 1 ? `${d.extras}wd` : 'wd', kind: 'extra' };
  if (d.extraType === 'noball') return { label: d.runs ? `${d.runs}nb` : 'nb', kind: 'extra' };
  if (d.runs === 6) return { label: '6', kind: 'six' };
  if (d.runs === 4) return { label: '4', kind: 'four' };
  if (d.extraType === 'bye') return { label: `${d.extras}b`, kind: 'extra' };
  if (d.extraType === 'legbye') return { label: `${d.extras}lb`, kind: 'extra' };
  return d.runs === 0 ? { label: '0', kind: 'dot' } : { label: String(d.runs), kind: 'run' };
}

export const surname = (name: string) => name.split(' ').slice(1).join(' ') || name;
export const oversText = (legal: number) => `${Math.floor(legal / 6)}.${legal % 6}`;
export const bucketOf = (runs: number): Bucket => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function howOut(d: Delivery): string {
  const b = surname(d.bowler);
  const f = d.fielder ? surname(d.fielder) : '';
  switch (d.wicketType) {
    case 'bowled': return `b ${b}`;
    case 'lbw': return `lbw b ${b}`;
    case 'caught': return !f || f === b ? `c and b ${b}` : `c ${f} b ${b}`;
    case 'stumped': return `st ${f} b ${b}`;
    case 'run out': return f ? `run out (${f})` : 'run out';
    default: return 'out';
  }
}

export interface OverGroup { innings: 1 | 2; over: number; balls: Delivery[]; runs: number; wickets: number; totalRuns: number; totalWickets: number; complete: boolean }

/** Groups one game's deliveries into overs with the running total after each. */
export function groupOvers(deliveries: Delivery[]): OverGroup[] {
  const groups: OverGroup[] = [];
  let innings = 0, runs = 0, wickets = 0;
  for (const d of deliveries) {
    if (d.innings !== innings) { innings = d.innings; runs = 0; wickets = 0; }
    runs += d.totalRuns;
    if (d.wicket) wickets++;
    let g = groups[groups.length - 1];
    if (!g || g.innings !== d.innings || g.over !== d.over) {
      g = { innings: d.innings, over: d.over, balls: [], runs: 0, wickets: 0, totalRuns: 0, totalWickets: 0, complete: false };
      groups.push(g);
    }
    g.balls.push(d);
    g.runs += d.totalRuns;
    if (d.wicket) g.wickets++;
    g.totalRuns = runs;
    g.totalWickets = wickets;
    g.complete = g.balls.filter(b => b.legal).length >= 6;
  }
  return groups;
}

/**
 * Rebuilds a full innings card from the stored deliveries. The scorecard on screen is therefore
 * always the sum of the balls the fan has actually received, never a second source of truth.
 */
export function buildCard(all: Delivery[], innings: 1 | 2, squad: string[] = []): InningsCard | null {
  const ds = all.filter(d => d.innings === innings);
  if (!ds.length) return null;
  const bat = new Map<string, BatterLine>();
  const bowl = new Map<string, BowlerLine & { overRuns: Map<number, { runs: number; legal: number }> }>();
  const extras = { total: 0, wides: 0, noballs: 0, byes: 0, legbyes: 0 };
  const fow: InningsCard['fallOfWickets'] = [];
  const stands: InningsCard['partnerships'] = [];
  let runs = 0, wickets = 0, legal = 0;

  const batter = (name: string) => {
    let b = bat.get(name);
    if (!b) bat.set(name, (b = { name, runs: 0, balls: 0, fours: 0, sixes: 0, strikeRate: 0, out: null, batting: false }));
    return b;
  };

  for (const d of ds) {
    const s = batter(d.striker);
    batter(d.nonStriker);
    let w = bowl.get(d.bowler);
    if (!w) bowl.set(d.bowler, (w = { name: d.bowler, balls: 0, overs: '0.0', maidens: 0, runs: 0, wickets: 0, economy: 0, bowling: false, overRuns: new Map() }));

    runs += d.totalRuns;
    s.runs += d.runs;
    if (d.extraType !== 'wide') s.balls++;
    if (d.runs === 4) s.fours++;
    if (d.runs === 6) s.sixes++;
    if (d.legal) { legal++; w.balls++; }
    if (d.extras) {
      extras.total += d.extras;
      if (d.extraType === 'wide') extras.wides += d.extras;
      if (d.extraType === 'noball') extras.noballs += d.extras;
      if (d.extraType === 'bye') extras.byes += d.extras;
      if (d.extraType === 'legbye') extras.legbyes += d.extras;
    }
    const conceded = d.runs + (d.extraType === 'wide' || d.extraType === 'noball' ? d.extras : 0);
    w.runs += conceded;
    const o = w.overRuns.get(d.over) ?? { runs: 0, legal: 0 };
    o.runs += conceded;
    if (d.legal) o.legal++;
    w.overRuns.set(d.over, o);

    let stand = stands[stands.length - 1];
    if (!stand || !stand.unbroken) stands.push((stand = { a: d.striker, b: d.nonStriker, runs: 0, balls: 0, unbroken: true }));
    stand.runs += d.totalRuns;
    if (d.legal) stand.balls++;

    if (d.wicket) {
      wickets++;
      stand.unbroken = false;
      if (d.wicketType !== 'run out') w.wickets++;
      const gone = d.dismissed ?? d.striker;
      batter(gone).out = howOut(d);
      fow.push({ wicket: wickets, runs, over: oversText(legal), batter: gone });
    }
  }

  const last = ds[ds.length - 1];
  for (const b of bat.values()) {
    b.strikeRate = b.balls ? (b.runs / b.balls) * 100 : 0;
    b.batting = !b.out && (b.name === last.striker || b.name === last.nonStriker);
  }
  const bowling = [...bowl.values()].map(({ overRuns, ...w }) => ({
    ...w,
    overs: oversText(w.balls),
    economy: w.balls ? (w.runs / w.balls) * 6 : 0,
    maidens: [...overRuns.values()].filter(o => o.legal === 6 && o.runs === 0).length,
    bowling: w.name === last.bowler,
  }));

  return {
    innings, team: last.battingTeam, runs, wickets, overs: oversText(legal), runRate: legal ? (runs / legal) * 6 : 0,
    extras, batting: [...bat.values()], yetToBat: squad.filter(n => !bat.has(n)), bowling, fallOfWickets: fow, partnerships: stands,
    overs_: groupOvers(ds).map(g => ({ over: g.over, runs: g.runs, wickets: g.wickets })),
  };
}

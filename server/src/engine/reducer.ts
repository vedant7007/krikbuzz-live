import type { BatterLine, BowlerLine, Bucket, Delivery, GameResult, InningsCard, Score, TeamId } from '../types';
import { SQUADS, TEAMS, openingBowler, otherTeam } from './teams';

/**
 * The laws of the game as a pure function: applyDelivery(state, delivery) -> new state.
 * Everything a fan sees (score, cards, run rate) is derived from here, so replaying the
 * stored deliveries always rebuilds exactly the same match.
 */
export const OVERS = 20;
export const BALLS = OVERS * 6;

export interface BatterState { name: string; runs: number; balls: number; fours: number; sixes: number; out: string | null }
export interface BowlerState { name: string; balls: number; maidens: number; runs: number; wickets: number }
type ThisOver = Score['thisOver'];

export interface InningsState {
  innings: 1 | 2;
  team: TeamId;
  runs: number;
  wickets: number;
  legalBalls: number;
  target: number | null;
  extras: InningsCard['extras'];
  batters: BatterState[];       // in the order they came in
  striker: string;
  nonStriker: string;
  bowlers: BowlerState[];       // in the order they came on
  bowler: string | null;        // whoever bowled the latest ball
  previousBowler: string | null; // bowled the over before the current one, so may not bowl this one
  bowlerOverRuns: number;       // charged to the bowler in this over, for maidens
  thisOver: ThisOver;
  overs: InningsCard['overs_'];
  fall: InningsCard['fallOfWickets'];
  partnerships: InningsCard['partnerships'];
  done: boolean;
}

export interface GameState { game: number; seq: number; innings: InningsState[]; result: GameResult | null }

export const oversText = (balls: number) => `${Math.floor(balls / 6)}.${balls % 6}`;
export const round2 = (n: number) => Math.round(n * 100) / 100;
export const rate = (runs: number, balls: number) => (balls ? round2((runs * 6) / balls) : 0);
export const bucketOf = (runs: number): Bucket => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');
const BUCKETS: Bucket[] = ['0-5', '6-10', '11+'];
/** 10 for the right bucket, 3 for the one next to it, otherwise nothing. */
export const pointsFor = (guess: Bucket, runs: number): number => {
  const off = Math.abs(BUCKETS.indexOf(guess) - BUCKETS.indexOf(bucketOf(runs)));
  return off === 0 ? 10 : off === 1 ? 3 : 0;
};

const newBatter = (name: string): BatterState => ({ name, runs: 0, balls: 0, fours: 0, sixes: 0, out: null });

function startInnings(innings: 1 | 2, team: TeamId, target: number | null): InningsState {
  const [a, b] = SQUADS[team];
  return {
    innings, team, target, runs: 0, wickets: 0, legalBalls: 0,
    extras: { total: 0, wides: 0, noballs: 0, byes: 0, legbyes: 0 },
    batters: [newBatter(a.name), newBatter(b.name)],
    striker: a.name, nonStriker: b.name,
    bowlers: [], bowler: null, previousBowler: null, bowlerOverRuns: 0,
    thisOver: [], overs: [], fall: [],
    partnerships: [{ a: a.name, b: b.name, runs: 0, balls: 0, unbroken: true }],
    done: false,
  };
}

/** The side batting first alternates from game to game. */
export const startGame = (game: number, first: TeamId = game % 2 ? 'GOL' : 'KON', seq = 0): GameState =>
  ({ game, seq, innings: [startInnings(1, first, null)], result: null });

export const current = (s: GameState): InningsState => s.innings[s.innings.length - 1];

/** The state as it stands for the next ball: moves on to the second innings or the next game when one has ended. */
export function readyForNext(s: GameState): GameState {
  const inn = current(s);
  if (!inn.done) return s;
  if (inn.innings === 1) return { ...s, innings: [inn, startInnings(2, otherTeam(inn.team), inn.runs + 1)] };
  return startGame(s.game + 1, undefined, s.seq);
}

function howOut(d: Delivery): string {
  switch (d.wicketType) {
    case 'bowled': return `b ${d.bowler}`;
    case 'lbw': return `lbw b ${d.bowler}`;
    case 'stumped': return `st ${d.fielder} b ${d.bowler}`;
    case 'caught': return d.fielder === d.bowler ? `c & b ${d.bowler}` : `c ${d.fielder} b ${d.bowler}`;
    default: return `run out (${d.fielder})`;
  }
}

function overLabel(d: Delivery): ThisOver[number] {
  const more = d.extras > 1 ? `+${d.extras - 1}` : '';
  if (d.wicket) return { label: 'W', kind: 'wicket' };
  if (d.extraType === 'wide') return { label: `wd${more}`, kind: 'extra' };
  if (d.extraType === 'noball') return { label: d.runs ? `nb+${d.runs}` : 'nb', kind: 'extra' };
  if (d.extraType === 'bye') return { label: `${d.extras}b`, kind: 'extra' };
  if (d.extraType === 'legbye') return { label: `${d.extras}lb`, kind: 'extra' };
  if (d.runs === 4) return { label: '4', kind: 'four' };
  if (d.runs === 6) return { label: '6', kind: 'six' };
  return d.runs ? { label: String(d.runs), kind: 'run' } : { label: '0', kind: 'dot' };
}

export function applyDelivery(before: GameState, d: Delivery): GameState {
  let s = before;
  if (d.game === s.game) s = readyForNext(s);
  else s = startGame(d.game, d.battingTeam, s.seq);
  if (d.game !== s.game) throw new Error(`game ${s.game} is over but delivery ${d.seq} belongs to it`);

  const old = current(s);
  if (d.innings !== old.innings || d.battingTeam !== old.team || d.striker !== old.striker || d.nonStriker !== old.nonStriker
    || d.over !== Math.floor(old.legalBalls / 6)) {
    throw new Error(`delivery ${d.seq} does not follow from the state before it`);
  }

  const inn: InningsState = { ...old, extras: { ...old.extras } };
  const newOver = old.legalBalls % 6 === 0 && old.overs.length === d.over;

  // Bowling figures: byes and leg byes are not the bowler's fault, wides and no-balls are.
  const charged = d.runs + (d.extraType === 'wide' || d.extraType === 'noball' ? d.extras : 0);
  if (newOver) {
    inn.previousBowler = old.bowler;
    inn.bowlerOverRuns = 0;
  }
  inn.bowler = d.bowler;
  inn.bowlerOverRuns += charged;
  if (!inn.bowlers.some((b) => b.name === d.bowler)) {
    inn.bowlers = [...inn.bowlers, { name: d.bowler, balls: 0, maidens: 0, runs: 0, wickets: 0 }];
  }
  const overDone = d.legal && (old.legalBalls + 1) % 6 === 0;
  const creditBowler = d.wicket && d.wicketType !== 'run out';
  inn.bowlers = inn.bowlers.map((b) => b.name !== d.bowler ? b : {
    ...b,
    balls: b.balls + (d.legal ? 1 : 0),
    runs: b.runs + charged,
    wickets: b.wickets + (creditBowler ? 1 : 0),
    maidens: b.maidens + (overDone && inn.bowlerOverRuns === 0 ? 1 : 0),
  });

  // Batting figures: a wide is not a ball faced, a no-ball is.
  const faced = d.extraType === 'wide' ? 0 : 1;
  inn.batters = inn.batters.map((b) => b.name !== d.striker ? b : {
    ...b,
    runs: b.runs + d.runs,
    balls: b.balls + faced,
    fours: b.fours + (d.runs === 4 ? 1 : 0),
    sixes: b.sixes + (d.runs === 6 ? 1 : 0),
  });

  inn.runs += d.totalRuns;
  inn.legalBalls += d.legal ? 1 : 0;
  if (d.extraType) {
    const key = { wide: 'wides', noball: 'noballs', bye: 'byes', legbye: 'legbyes' }[d.extraType] as 'wides';
    inn.extras[key] += d.extras;
    inn.extras.total += d.extras;
  }
  inn.thisOver = newOver ? [overLabel(d)] : [...old.thisOver, overLabel(d)];
  inn.overs = newOver ? [...old.overs, { over: d.over, runs: 0, wickets: 0 }] : old.overs;
  inn.overs = inn.overs.map((o) => o.over !== d.over ? o : { ...o, runs: o.runs + d.totalRuns, wickets: o.wickets + (d.wicket ? 1 : 0) });
  const stand = inn.partnerships[inn.partnerships.length - 1];
  const grown = { ...stand, runs: stand.runs + d.totalRuns, balls: stand.balls + faced };
  inn.partnerships = [...inn.partnerships.slice(0, -1), grown];

  // Who is at which end. The one-run penalty for a wide or no-ball is not run.
  const ran = d.extraType === 'wide' ? d.extras - 1 : d.extraType === 'noball' ? d.runs : d.totalRuns;
  // In a run out the pair had crossed on the run that failed, so count that attempt too.
  const crossings = ran + (d.wicketType === 'run out' ? 1 : 0);
  let ends: [string, string] = crossings % 2 ? [d.nonStriker, d.striker] : [d.striker, d.nonStriker];

  if (d.wicket) {
    const gone = d.dismissed ?? d.striker;
    inn.wickets += 1;
    inn.batters = inn.batters.map((b) => (b.name === gone ? { ...b, out: howOut(d) } : b));
    inn.fall = [...inn.fall, { wicket: inn.wickets, runs: inn.runs, over: oversText(inn.legalBalls), batter: gone }];
    inn.partnerships = [...inn.partnerships.slice(0, -1), { ...grown, unbroken: false }];
    const next = SQUADS[inn.team][inn.batters.length];
    if (inn.wickets < 10 && next) {
      inn.batters = [...inn.batters, newBatter(next.name)];
      ends = [ends[0] === gone ? next.name : ends[0], ends[1] === gone ? next.name : ends[1]];
      inn.partnerships = [...inn.partnerships, { a: ends[0], b: ends[1], runs: 0, balls: 0, unbroken: true }];
    }
  }
  if (overDone) ends = [ends[1], ends[0]];
  [inn.striker, inn.nonStriker] = ends;

  inn.done = inn.wickets >= 10 || inn.legalBalls >= BALLS || (inn.target !== null && inn.runs >= inn.target);

  const next: GameState = { game: d.game, seq: d.seq, innings: [...s.innings.slice(0, -1), inn], result: null };
  if (inn.done && inn.innings === 2) next.result = resultOf(next, d.at);
  return next;
}

const batterLine = (inn: InningsState, b: BatterState): BatterLine => ({
  name: b.name, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes,
  strikeRate: b.balls ? round2((b.runs * 100) / b.balls) : 0,
  out: b.out,
  batting: !b.out && !inn.done && (b.name === inn.striker || b.name === inn.nonStriker),
});
const bowlerLine = (inn: InningsState, b: BowlerState): BowlerLine => ({
  name: b.name, balls: b.balls, overs: oversText(b.balls), maidens: b.maidens, runs: b.runs, wickets: b.wickets,
  economy: rate(b.runs, b.balls), bowling: !inn.done && b.name === inn.bowler,
});

export function cardOf(inn: InningsState): InningsCard {
  return {
    innings: inn.innings, team: inn.team, runs: inn.runs, wickets: inn.wickets,
    overs: oversText(inn.legalBalls), runRate: rate(inn.runs, inn.legalBalls), extras: inn.extras,
    batting: inn.batters.map((b) => batterLine(inn, b)),
    yetToBat: SQUADS[inn.team].slice(inn.batters.length).map((p) => p.name),
    bowling: inn.bowlers.map((b) => bowlerLine(inn, b)),
    fallOfWickets: inn.fall, partnerships: inn.partnerships, overs_: inn.overs,
  };
}

export function scoreOf(s: GameState): Score {
  const inn = current(s);
  const bowlingTeam = otherTeam(inn.team);
  const line = (name: string) => batterLine(inn, inn.batters.find((b) => b.name === name)!);
  const bowler = inn.bowlers.find((b) => b.name === inn.bowler) ?? { name: openingBowler(bowlingTeam).name, balls: 0, maidens: 0, runs: 0, wickets: 0 };
  const stand = inn.partnerships[inn.partnerships.length - 1];
  const first = s.innings.length === 2 ? s.innings[0] : null;
  const ballsLeft = BALLS - inn.legalBalls;
  const need = inn.target === null ? null : Math.max(0, inn.target - inn.runs);
  return {
    game: s.game, innings: inn.innings, battingTeam: inn.team, bowlingTeam,
    runs: inn.runs, wickets: inn.wickets, legalBalls: inn.legalBalls, overs: oversText(inn.legalBalls),
    runRate: rate(inn.runs, inn.legalBalls),
    target: inn.target, need, ballsLeft,
    requiredRate: need === null ? null : ballsLeft ? rate(need, ballsLeft) : 0,
    striker: line(inn.striker), nonStriker: line(inn.nonStriker), bowler: bowlerLine(inn, bowler),
    partnership: { runs: stand.runs, balls: stand.balls },
    thisOver: inn.thisOver,
    winProbability: winProbability(inn),
    first: first && { team: first.team, runs: first.runs, wickets: first.wickets, overs: oversText(first.legalBalls) },
  };
}

/** Share of a full side's scoring power left with this many wickets down. */
const RESOURCES = [1, 0.97, 0.93, 0.87, 0.79, 0.69, 0.56, 0.42, 0.28, 0.15, 0];
export const PAR = 168;

/** Chance (0..100) that the batting side wins: runs we expect from here against runs required. */
export function winProbability(inn: InningsState): number {
  const left = BALLS - inn.legalBalls;
  if (inn.innings === 2 && inn.done) return inn.runs >= inn.target! ? 100 : inn.runs === inn.target! - 1 ? 50 : 0;
  const power = inn.done ? 0 : RESOURCES[inn.wickets];
  // The chase figures were fitted to 500 simulated games: a side that knows its target finds extra runs.
  const expected = inn.innings === 1 ? left * 1.42 * power : left * 1.5 * power ** 0.6;
  const goal = inn.innings === 1 ? PAR : inn.target!;
  const spread = inn.innings === 1 ? 26 + Math.sqrt(left) * 0.8 : 1 + Math.sqrt(left) * 2.6;
  const p = 100 / (1 + Math.exp((-1.7 * (inn.runs + expected - goal)) / spread));
  return Math.min(99, Math.max(1, Math.round(p)));
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function resultOf(s: GameState, at: string): GameResult {
  const [one, two] = s.innings;
  const total = (i: InningsState) => ({ team: i.team, score: `${i.runs}/${i.wickets} (${oversText(i.legalBalls)})` });
  let winner: TeamId | null = null;
  let text = 'Match tied';
  if (two.runs > one.runs) {
    winner = two.team;
    text = `${TEAMS[winner].name} won by ${plural(10 - two.wickets, 'wicket')} with ${plural(BALLS - two.legalBalls, 'ball')} left`;
    if (two.legalBalls === BALLS) text = `${TEAMS[winner].name} won by ${plural(10 - two.wickets, 'wicket')} off the last ball`;
  } else if (one.runs > two.runs) {
    winner = one.team;
    text = `${TEAMS[winner].name} won by ${plural(one.runs - two.runs, 'run')}`;
  }
  const bat = [...one.batters, ...two.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const bowl = [...one.bowlers, ...two.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  return {
    game: s.game, winner, text, first: total(one), second: total(two), endedAt: at,
    topScorer: `${bat.name} ${bat.runs}${bat.out ? '' : '*'} (${bat.balls})`,
    topBowler: `${bowl.name} ${bowl.wickets}/${bowl.runs}`,
  };
}

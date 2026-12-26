import type { Delivery, TeamId } from '../types';
import { BALLS, OVERS, current, readyForNext, type GameState, type InningsState } from './reducer';
import { between, geometryFor, weighted, type Outcome, type Rng } from './geometry';
import { SQUADS, bowlersOf, findPlayer, keeperOf, openingBowler, otherTeam, type Player } from './teams';

/** Decides what happens next. All randomness lives here; the rules live in the reducer. */
export type Forced = 'wicket' | 'six' | 'four' | 'dot';
export type DraftDelivery = Omit<Delivery, 'seq' | 'matchId' | 'at' | 'commentary' | 'commentarySource'>;

/** Small seedable generator, so tests can replay the same match. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Can these overs still be bowled out with nobody bowling two in a row? Always using the bowler with most left is optimal. */
function canFinish(left: Map<string, number>, last: string, overs: number): boolean {
  const caps = new Map(left);
  let previous = last;
  for (let i = 0; i < overs; i++) {
    const next = [...caps].filter(([n, c]) => c > 0 && n !== previous).sort((a, b) => b[1] - a[1])[0];
    if (!next) return false;
    caps.set(next[0], next[1] - 1);
    previous = next[0];
  }
  return true;
}

function pickBowler(inn: InningsState, team: TeamId, over: number, rng: Rng): Player {
  if (inn.legalBalls % 6 !== 0 || inn.overs.length > over) return findPlayer(team, inn.bowler!); // mid-over
  if (over === 0) return openingBowler(team);
  const left = new Map(bowlersOf(team).map((p) => [p.name, 4 - Math.ceil((inn.bowlers.find((b) => b.name === p.name)?.balls ?? 0) / 6)]));
  const options = bowlersOf(team).filter((p) => {
    if (p.name === inn.bowler || !left.get(p.name)) return false;
    const after = new Map(left).set(p.name, left.get(p.name)! - 1);
    return canFinish(after, p.name, OVERS - over - 1);
  });
  // Quicks with the new ball and at the death, spinners through the middle, best bowlers more often.
  const paceTime = over < 5 || over >= 15;
  return weighted(rng, options.map((p) => [p, (0.3 + p.bowl!.skill) ** 2 * ((p.bowl!.kind === 'pace') === paceTime ? 3 : 1)]));
}

/** -1 (block everything) .. 1 (swing at everything). */
function intent(inn: InningsState): number {
  const over = Math.floor(inn.legalBalls / 6);
  const phase = over < 6 ? 0.12 : over < 16 ? 0 : 0.42;
  const collapse = Math.max(0, inn.wickets - (2 + over / 3.2)) * 0.13;
  if (inn.target === null) return phase - collapse;
  const left = BALLS - inn.legalBalls;
  const required = ((inn.target - inn.runs) * 6) / left;
  const usual = over < 6 ? 8.2 : over < 16 ? 8.4 : 9.6;
  return Math.max(-0.45, Math.min(0.75, phase - collapse + (required - usual) * 0.075));
}

function decide(inn: InningsState, batter: Player, bowler: Player, facedSoFar: number, rng: Rng): Outcome {
  const a = intent(inn);
  const over = Math.floor(inn.legalBalls / 6);
  const settled = Math.min(1, facedSoFar / 15);          // batters get better once they are in
  const edge = batter.bat * 0.85 + settled * 0.15 - 0.55 - (bowler.bowl!.skill - 0.6) * 0.55;
  const powerplay = over < 6;
  const none = { runs: 0, extras: 0, extraType: null, wicketType: null } as const;

  const extra = rng();
  if (extra < 0.034) return { ...none, extraType: 'wide', extras: weighted(rng, [[1, 90], [2, 5], [3, 1], [5, 4]]) };
  if (extra < 0.040) {
    const runs = weighted(rng, [[0, 40], [1, 32], [2, 6], [4, 12], [6, 10]]);
    // The only way out off a no-ball is a run out, and it is rare.
    return { ...none, extraType: 'noball', extras: 1, runs: rng() < 0.02 ? 0 : runs, wicketType: rng() < 0.02 ? 'run out' : null };
  }
  if (extra < 0.053) return { ...none, extraType: 'legbye', extras: weighted(rng, [[1, 86], [2, 8], [4, 6]]) };
  if (extra < 0.057) return { ...none, extraType: 'bye', extras: weighted(rng, [[1, 68], [2, 12], [4, 20]]) };

  const wicket = Math.max(0.012, 0.06 * (1 + a * 0.85) * (1 - edge * 0.85));
  const six = Math.max(0.004, 0.043 * (1 + a * 1.2) * (1 + edge * 1.25) * (powerplay ? 0.85 : 1));
  const four = Math.max(0.015, 0.103 * (1 + a * 0.4) * (1 + edge * 0.9) * (powerplay ? 1.25 : 0.95));
  const single = 0.375 * (powerplay ? 0.82 : 1.05) * (1 + edge * 0.15);
  const two = 0.064 * (powerplay ? 0.8 : 1.1);
  const three = 0.005;
  const dot = Math.max(0.12, 1 - wicket - six - four - single - two - three - a * 0.05);
  const pick = weighted<number | 'W'>(rng, [['W', wicket], [6, six], [4, four], [1, single], [2, two], [3, three], [0, dot]]);
  return pick === 'W' ? wicketOutcome(bowler, rng) : { ...none, runs: pick };
}

function wicketOutcome(bowler: Player, rng: Rng, allowRunOut = true): Outcome {
  const spinner = bowler.bowl!.kind === 'spin';
  const type = weighted<'caught' | 'bowled' | 'lbw' | 'stumped' | 'run out'>(rng, [
    ['caught', 62], ['bowled', spinner ? 13 : 19], ['lbw', spinner ? 11 : 9], ['stumped', spinner ? 7 : 0], ['run out', allowRunOut ? 7 : 0]]);
  return { runs: type === 'run out' && rng() < 0.4 ? 1 : 0, extras: 0, extraType: null, wicketType: type };
}

/** The next delivery for this state. `forced` lets an admin ask for a particular outcome. */
export function nextDelivery(before: GameState, rng: Rng, forced?: Forced): DraftDelivery {
  const s = readyForNext(before);
  const inn = current(s);
  const over = Math.floor(inn.legalBalls / 6);
  const fielding = otherTeam(inn.team);
  const batter = findPlayer(inn.team, inn.striker);
  const bowler = pickBowler(inn, fielding, over, rng);
  const faced = inn.batters.find((b) => b.name === inn.striker)!.balls;

  let o = decide(inn, batter, bowler, faced, rng);
  if (forced) {
    o = forced === 'wicket' ? wicketOutcome(bowler, rng, false)
      : { runs: forced === 'six' ? 6 : forced === 'four' ? 4 : 0, extras: 0, extraType: null, wicketType: null };
  }
  // The winning run ends the match before any second run can go wrong.
  if (o.wicketType === 'run out' && inn.target !== null && inn.runs + o.runs + o.extras >= inn.target) o = { ...o, wicketType: null };

  const g = geometryFor(o, bowler.bowl!.kind, over, !!batter.left, rng);
  const wicket = o.wicketType !== null;
  const others = SQUADS[fielding].filter((p) => p.name !== bowler.name && !p.keeper);
  const anyone = others[Math.floor(rng() * others.length)].name;
  const fielder = !wicket || o.wicketType === 'bowled' || o.wicketType === 'lbw' ? null
    : o.wicketType === 'stumped' || g.catcher === 'keeper' ? keeperOf(fielding).name
      : g.catcher === 'bowler' ? bowler.name : anyone;
  // Usually the partner coming to the danger end is the one short of the crease.
  const dismissed = !wicket ? null : o.wicketType === 'run out' && rng() < 0.45 ? inn.nonStriker : inn.striker;
  const [slow, fast] = bowler.bowl!.speed;
  const legal = o.extraType !== 'wide' && o.extraType !== 'noball';

  return {
    game: s.game, innings: inn.innings, over, ball: (inn.legalBalls % 6) + 1, battingTeam: inn.team,
    striker: inn.striker, nonStriker: inn.nonStriker, bowler: bowler.name,
    runs: o.runs, extras: o.extras, extraType: o.extraType, totalRuns: o.runs + o.extras, legal,
    wicket, wicketType: o.wicketType, dismissed, fielder,
    shot: g.shot, leftHanded: !!batter.left,
    speedKph: Math.round(between(rng, slow, fast) * 10) / 10,
    pitchX: g.pitchX, pitchY: g.pitchY, angle: g.angle, distance: g.distance, aerial: g.aerial,
  };
}

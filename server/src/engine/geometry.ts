import type { ExtraType, WicketType } from '../types';

/**
 * Where a ball pitched, which shot was played and where it went. The client draws all of
 * this, so the numbers have to agree with each other: a cover drive goes through cover, a
 * pull comes off a short ball, a six carries past the rope.
 *
 * Angles are for a right-hander: 0 is straight back over the bowler, + is his off side.
 * They are mirrored at the very end for a left-hander.
 */
export type Rng = () => number;
export type Length = 'yorker' | 'full' | 'good' | 'short';
export type Kind = 'pace' | 'spin';
export const ROPE = 70;

export const between = (rng: Rng, a: number, b: number) => a + (b - a) * rng();
export function weighted<T>(rng: Rng, options: [T, number][]): T {
  let roll = rng() * options.reduce((sum, [, w]) => sum + Math.max(0, w), 0);
  for (const [value, w] of options) {
    roll -= Math.max(0, w);
    if (roll < 0) return value;
  }
  return options[options.length - 1][0];
}

type Side = 'off' | 'middle' | 'leg';
interface Shot {
  name: string;
  angle: [number, number];
  lengths: Length[];
  sides: Side[];
  /** How often it is played for a dot, along the ground for runs, for four, for six, and for a catch in the deep or ring. */
  dot?: number; run?: number; four?: number; six?: number; caught?: number;
  only?: Kind;
}

const SHOTS: Shot[] = [
  { name: 'forward defence', angle: [-28, 34], lengths: ['full', 'good'], sides: ['off', 'middle'], dot: 10 },
  { name: 'back-foot defence', angle: [-40, 45], lengths: ['good', 'short'], sides: ['off', 'middle'], dot: 7 },
  { name: 'dug out', angle: [-25, 25], lengths: ['yorker'], sides: ['off', 'middle', 'leg'], dot: 8, run: 4 },
  { name: 'straight drive', angle: [-12, 12], lengths: ['full', 'yorker'], sides: ['middle', 'off'], dot: 2, run: 3, four: 5 },
  { name: 'off drive', angle: [14, 38], lengths: ['full'], sides: ['off', 'middle'], dot: 3, run: 5, four: 4, caught: 1 },
  { name: 'cover drive', angle: [40, 75], lengths: ['full', 'good'], sides: ['off'], dot: 4, run: 6, four: 8, caught: 2 },
  { name: 'square cut', angle: [80, 110], lengths: ['short'], sides: ['off'], dot: 4, run: 6, four: 7, caught: 3 },
  { name: 'late cut', angle: [120, 155], lengths: ['good', 'short'], sides: ['off'], run: 3, four: 3 },
  { name: 'upper cut', angle: [122, 152], lengths: ['short'], sides: ['off'], six: 1.5, caught: 1, only: 'pace' },
  { name: 'dab to third', angle: [115, 150], lengths: ['good', 'short'], sides: ['off'], run: 5 },
  { name: 'push into the covers', angle: [42, 74], lengths: ['good', 'full'], sides: ['off', 'middle'], dot: 4, run: 6 },
  { name: 'on drive', angle: [-35, -15], lengths: ['full'], sides: ['middle', 'leg'], dot: 2, run: 5, four: 4 },
  { name: 'tuck off the hips', angle: [-100, -55], lengths: ['good', 'short'], sides: ['leg', 'middle'], dot: 2, run: 8 },
  { name: 'flick', angle: [-110, -62], lengths: ['full', 'good', 'yorker'], sides: ['leg', 'middle'], dot: 2, run: 6, four: 5, six: 2, caught: 1.5 },
  { name: 'pull', angle: [-115, -62], lengths: ['short'], sides: ['middle', 'leg', 'off'], dot: 1, run: 5, four: 7, six: 7, caught: 6 },
  { name: 'leg glance', angle: [-165, -130], lengths: ['full', 'good', 'short'], sides: ['leg'], run: 5, four: 4 },
  { name: 'sweep', angle: [-122, -78], lengths: ['full', 'good'], sides: ['middle', 'leg'], run: 5, four: 5, caught: 2, only: 'spin' },
  { name: 'reverse sweep', angle: [88, 125], lengths: ['full', 'good'], sides: ['off', 'middle'], run: 2, four: 3, caught: 1, only: 'spin' },
  { name: 'slog sweep', angle: [-88, -46], lengths: ['full', 'good'], sides: ['middle', 'leg', 'off'], six: 8, caught: 5, only: 'spin' },
  { name: 'lofted straight drive', angle: [-16, 16], lengths: ['full', 'good', 'yorker'], sides: ['off', 'middle'], four: 2, six: 9, caught: 5 },
  { name: 'inside-out drive', angle: [36, 64], lengths: ['full', 'good'], sides: ['off', 'middle', 'leg'], four: 2, six: 4, caught: 3 },
  { name: 'slog over midwicket', angle: [-70, -36], lengths: ['full', 'good', 'short'], sides: ['middle', 'leg', 'off'], four: 2, six: 8, caught: 6 },
];
export const shotRange = (name: string) => SHOTS.find((s) => s.name === name)?.angle;

export interface Outcome { runs: number; extras: number; extraType: ExtraType; wicketType: WicketType }
export interface Geometry {
  shot: string; pitchX: number; pitchY: number; angle: number; distance: number; aerial: boolean;
  /** Who took it, when it was a catch: 'keeper', 'bowler' or any other fielder. */
  catcher: 'keeper' | 'bowler' | 'field' | null;
}

const METRES: Record<Kind, Record<Length, [number, number]>> = {
  pace: { yorker: [0, 1.6], full: [1.8, 4.6], good: [5.4, 7.8], short: [8.4, 11] },
  spin: { yorker: [0, 1], full: [1.4, 3.1], good: [3.4, 5.4], short: [5.8, 8] },
};
/** The word for a length, read back from where the ball pitched. */
export function lengthOf(pitchY: number, kind: Kind): Length {
  const m = METRES[kind];
  return pitchY < m.full[0] ? 'yorker' : pitchY < m.good[0] ? 'full' : pitchY < m.short[0] ? 'good' : 'short';
}
const sideOf = (x: number): Side => (x > 0.13 ? 'off' : x < -0.1 ? 'leg' : 'middle');

function pickLength(rng: Rng, kind: Kind, over: number, o: Outcome): Length {
  const death = over >= 16;
  const big = o.runs >= 4;
  if (o.wicketType === 'lbw') return weighted(rng, [['full', 5], ['good', 3], ['yorker', 2]]);
  if (o.wicketType === 'bowled') return weighted(rng, [['yorker', death ? 5 : 2], ['full', 4], ['good', 4]]);
  if (o.wicketType === 'stumped') return weighted(rng, [['full', 2], ['good', 5]]);
  return kind === 'pace'
    ? weighted(rng, [['yorker', (death ? 3 : 0.5) * (big ? 0.25 : 1)], ['full', big ? 4 : 2.5], ['good', big ? 2 : 5], ['short', big ? 3.5 : 2.5]])
    : weighted(rng, [['yorker', 0.2], ['full', big ? 4 : 3], ['good', big ? 3 : 6], ['short', big ? 2.5 : 1.2]]);
}

export function geometryFor(o: Outcome, kind: Kind, over: number, left: boolean, rng: Rng): Geometry {
  const length = pickLength(rng, kind, over, o);
  let pitchY = between(rng, ...METRES[kind][length]);
  let pitchX = weighted<() => number>(rng, [
    [() => between(rng, 0.14, 0.55), 6], [() => between(rng, -0.09, 0.12), 3.2], [() => between(rng, -0.34, -0.11), 1.8]])();
  let shot = '';
  let angle = 0;
  let distance = 0;
  let aerial = false;
  let catcher: Geometry['catcher'] = null;
  const past = () => { angle = between(rng, 174, 186); distance = between(rng, 11, 13.5); }; // through to the keeper

  if (o.extraType === 'wide') {
    pitchX = rng() < 0.62 ? between(rng, 0.92, 1.3) : between(rng, -0.75, -0.45);
    shot = 'left alone';
    past();
    if (o.extras > 1) {
      angle = between(rng, 160, 178) * (pitchX > 0 ? 1 : -1);
      distance = o.extras === 5 ? ROPE : between(rng, 24, 50);
    }
  } else if (o.extraType === 'bye' || o.extraType === 'legbye') {
    if (o.extraType === 'bye') shot = 'beaten';
    else { shot = 'off the pads'; pitchX = between(rng, -0.3, 0.05); }
    angle = o.extraType === 'bye' ? between(rng, 162, 198) : between(rng, -150, -95);
    distance = o.extras === 4 ? ROPE : between(rng, 14, 32) + o.extras * 5;
  } else if (o.wicketType === 'bowled' || o.wicketType === 'lbw') {
    pitchX = o.wicketType === 'lbw' ? between(rng, -0.08, 0.16) : between(rng, -0.12, 0.3);
    shot = o.wicketType === 'lbw' ? 'trapped in front' : weighted(rng, [['played on', 1], ['through the gate', 4], ['missed slog', 3]]);
  } else if (o.wicketType === 'stumped') {
    shot = 'down the track and beaten';
    pitchX = between(rng, 0.1, 0.5);
    past();
  } else if (o.wicketType === 'caught') {
    aerial = true;
    const where = weighted<'keeper' | 'bowler' | 'ring' | 'deep'>(rng, [
      ['keeper', kind === 'pace' ? 2.6 : 1.4], ['bowler', 0.5], ['ring', 3], ['deep', over >= 6 ? 7 : 3.5]]);
    if (where === 'keeper') {
      shot = 'edged behind';
      pitchX = between(rng, 0.14, 0.5);
      angle = between(rng, 168, 184);
      distance = between(rng, 11, 13.5);
      catcher = 'keeper';
    } else if (where === 'bowler') {
      shot = 'chipped back';
      angle = between(rng, -7, 7);
      distance = between(rng, 14, 18);
      catcher = 'bowler';
    } else {
      const s = pickShot(rng, 'caught', length, pitchX, kind);
      shot = s.name;
      angle = between(rng, ...s.angle);
      distance = where === 'ring' ? between(rng, 20, 38) : between(rng, 55, 68);
      catcher = 'field';
    }
  } else if (o.runs === 0 && o.wicketType !== 'run out' && rng() < 0.24) {
    shot = rng() < 0.5 && pitchX > 0.2 ? 'left alone' : 'beaten';
    if (shot === 'beaten') pitchX = between(rng, 0.08, 0.45);
    past();
  } else {
    const use = o.runs === 6 ? 'six' : o.runs === 4 ? 'four' : o.runs ? 'run' : o.wicketType === 'run out' ? 'run' : 'dot';
    // An edge past the slips is part of the game too.
    if (use === 'four' && kind === 'pace' && rng() < 0.08) {
      shot = 'thick edge';
      pitchX = between(rng, 0.14, 0.5);
      angle = between(rng, 142, 166);
    } else {
      const s = pickShot(rng, use, length, pitchX, kind);
      shot = s.name;
      angle = between(rng, ...s.angle);
    }
    aerial = o.runs === 6 || /lofted|inside-out|slog/.test(shot);
    distance = o.runs === 6 ? between(rng, 72, 90) + (rng() < 0.25 ? between(rng, 4, 15) : 0)
      : o.runs === 4 ? ROPE
        : o.runs === 3 ? between(rng, 60, 69)
          : o.runs === 2 ? between(rng, 45, 66)
            : o.runs === 1 ? (/dug out|tuck/.test(shot) ? between(rng, 18, 48) : between(rng, 20, 60))
              : o.wicketType === 'run out' ? between(rng, 14, 34)
                : /defence/.test(shot) ? between(rng, 1.5, 9) : between(rng, 8, 25);
  }

  if (left) angle = -angle;
  if (angle > 180) angle -= 360;
  if (angle < -180) angle += 360;
  const r = (n: number, d: number) => Math.round(n * d) / d + 0;
  pitchY = Math.min(12, pitchY);
  return { shot, pitchX: r(pitchX, 100), pitchY: r(pitchY, 10), angle: r(angle, 10), distance: r(distance, 10), aerial, catcher };
}

function pickShot(rng: Rng, use: 'dot' | 'run' | 'four' | 'six' | 'caught', length: Length, x: number, kind: Kind): Shot {
  const usable = SHOTS.filter((s) => s[use] && (!s.only || s.only === kind));
  const fits = usable.filter((s) => s.lengths.includes(length) && s.sides.includes(sideOf(x)));
  const near = fits.length ? fits : usable.filter((s) => s.lengths.includes(length));
  return weighted(rng, (near.length ? near : usable).map((s) => [s, s[use]!]));
}

/** Name of the fielding position a ball went to, in plain words, for the commentary. */
export function positionOf(angle: number, distance: number, left: boolean): string {
  const a = left ? -angle : angle;
  const deep = distance > 40;
  if (Math.abs(a) > 162) return distance < 16 ? 'the keeper' : 'fine third';
  if (Math.abs(a) <= 13 && distance < 19) return 'the bowler';
  if (a >= 0) {
    if (a < 38) return deep ? 'long-off' : 'mid-off';
    if (a < 78) return deep ? 'deep extra cover' : 'cover';
    if (a < 112) return deep ? 'deep point' : 'backward point';
    return deep ? 'deep third' : 'short third';
  }
  if (a > -36) return deep ? 'long-on' : 'mid-on';
  if (a > -78) return deep ? 'deep midwicket' : 'midwicket';
  if (a > -108) return deep ? 'deep square leg' : 'square leg';
  return deep ? 'fine leg' : 'short fine leg';
}

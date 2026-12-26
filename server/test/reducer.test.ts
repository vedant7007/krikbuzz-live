import { describe, expect, it } from 'vitest';
import { applyDelivery, bucketOf, cardOf, current, pointsFor, readyForNext, scoreOf, startGame, type GameState } from '../src/engine/reducer';
import type { Delivery } from '../src/types';

const A = 'Ishaan Varde', B = 'Kabir Malhotra', C = 'Rehan Qureshi';
type Part = Partial<Delivery>;
/** Bowls one ball at the state, filling in whatever the test does not care about. */
function ball(s: GameState, p: Part = {}): GameState {
  const r = readyForNext(s);
  const inn = current(r);
  const runs = p.runs ?? 0, extras = p.extras ?? 0;
  const over = Math.floor(inn.legalBalls / 6);
  return applyDelivery(s, {
    seq: s.seq + 1, matchId: 'demo', game: r.game, innings: inn.innings, over, ball: (inn.legalBalls % 6) + 1, battingTeam: inn.team,
    striker: inn.striker, nonStriker: inn.nonStriker, bowler: over % 2 ? 'Imran Kazi' : 'Vikrant Salvi', runs, extras, extraType: null, totalRuns: runs + extras,
    legal: p.extraType !== 'wide' && p.extraType !== 'noball', wicket: !!p.wicketType, wicketType: null, dismissed: p.wicketType ? inn.striker : null,
    fielder: null, shot: 'x', leftHanded: false, speedKph: 130, pitchX: 0, pitchY: 6, angle: 0, distance: 0, aerial: false, commentary: null, commentarySource: null,
    at: '2026-12-26T00:00:00.000Z', ...p,
  });
}
const play = (parts: Part[], s = startGame(1)) => parts.reduce(ball, s);
const ends = (s: GameState) => [current(s).striker, current(s).nonStriker];
const batter = (s: GameState, name: string) => cardOf(current(s)).batting.find((b) => b.name === name)!;
const bowler = (s: GameState, name = 'Vikrant Salvi') => cardOf(current(s)).bowling.find((b) => b.name === name)!;
const wide = (extras = 1): Part => ({ extraType: 'wide', extras });
const caught: Part = { wicketType: 'caught', fielder: 'Rudra Kamat' };

describe('strike', () => {
  it('changes on odd runs only', () => {
    expect(ends(play([{ runs: 1 }]))).toEqual([B, A]);
    expect(ends(play([{ runs: 2 }]))).toEqual([A, B]);
    expect(ends(play([{ runs: 3 }]))).toEqual([B, A]);
    expect(ends(play([{ runs: 4 }]))).toEqual([A, B]);
  });
  it('changes on byes and leg byes that were run', () => {
    expect(ends(play([{ extraType: 'bye', extras: 1 }]))).toEqual([B, A]);
    expect(ends(play([{ extraType: 'legbye', extras: 2 }]))).toEqual([A, B]);
  });
  it('ignores the penalty run of a wide or no-ball', () => {
    expect(ends(play([wide(1)]))).toEqual([A, B]);
    expect(ends(play([wide(2)]))).toEqual([B, A]);
    expect(ends(play([{ extraType: 'noball', extras: 1 }]))).toEqual([A, B]);
    expect(ends(play([{ extraType: 'noball', extras: 1, runs: 1 }]))).toEqual([B, A]);
  });
  it('changes at the end of an over, and a single off the last ball keeps the strike', () => {
    expect(ends(play(Array(6).fill({})))).toEqual([B, A]);
    expect(ends(play([...Array(5).fill({}), { runs: 1 }]))).toEqual([A, B]);
  });
  it('brings the new batter in on strike after a catch', () => {
    expect(ends(play([caught]))).toEqual([C, B]);
  });
  it('puts the new batter at the other end when the wicket ends the over', () => {
    expect(ends(play([...Array(5).fill({}), caught]))).toEqual([B, C]);
  });
  it('handles run outs at either end', () => {
    // Out going for the first run: the pair had crossed, so the survivor is on strike.
    expect(ends(play([{ wicketType: 'run out', dismissed: A }]))).toEqual([B, C]);
    // Non-striker out coming to the striker's end: the new batter takes strike.
    expect(ends(play([{ wicketType: 'run out', dismissed: B }]))).toEqual([C, A]);
    // One completed, out on the second.
    expect(ends(play([{ runs: 1, wicketType: 'run out', dismissed: A }]))).toEqual([C, B]);
    expect(ends(play([{ runs: 1, wicketType: 'run out', dismissed: B }]))).toEqual([A, C]);
  });
});

describe('figures', () => {
  it('does not count a wide as a ball faced or bowled', () => {
    const s = play([wide(), { runs: 4 }]);
    expect(batter(s, A)).toMatchObject({ runs: 4, balls: 1, fours: 1 });
    expect(bowler(s)).toMatchObject({ balls: 1, runs: 5 });
    expect(scoreOf(s)).toMatchObject({ runs: 5, legalBalls: 1, overs: '0.1', runRate: 30 });
  });
  it('counts a no-ball as faced but not as bowled, and charges the bowler for all of it', () => {
    const s = play([{ extraType: 'noball', extras: 1, runs: 6 }]);
    expect(batter(s, A)).toMatchObject({ runs: 6, balls: 1, sixes: 1 });
    expect(bowler(s)).toMatchObject({ balls: 0, runs: 7 });
    expect(cardOf(current(s)).extras).toEqual({ total: 1, wides: 0, noballs: 1, byes: 0, legbyes: 0 });
  });
  it('does not charge byes and leg byes to the bowler or the batter', () => {
    const s = play([{ extraType: 'bye', extras: 4 }, { extraType: 'legbye', extras: 1 }]);
    expect(bowler(s)).toMatchObject({ balls: 2, runs: 0 });
    expect(batter(s, A)).toMatchObject({ runs: 0, balls: 2 });
    expect(scoreOf(s).runs).toBe(5);
  });
  it('credits the bowler with every wicket except a run out', () => {
    expect(bowler(play([caught])).wickets).toBe(1);
    expect(bowler(play([{ wicketType: 'run out' }])).wickets).toBe(0);
    expect(batter(play([caught]), A).out).toBe('c Rudra Kamat b Vikrant Salvi');
    expect(batter(play([{ wicketType: 'caught', fielder: 'Vikrant Salvi' }]), A).out).toBe('c & b Vikrant Salvi');
  });
  it('gives a maiden for byes but not for a wide', () => {
    expect(bowler(play([...Array(5).fill({}), { extraType: 'bye', extras: 1 }])).maidens).toBe(1);
    expect(bowler(play([wide(), ...Array(6).fill({})])).maidens).toBe(0);
  });
  it('keeps the fall of wickets and partnerships', () => {
    const s = play([{ runs: 4 }, wide(), caught, { runs: 2 }]);
    const card = cardOf(current(s));
    expect(card.fallOfWickets).toEqual([{ wicket: 1, runs: 5, over: '0.2', batter: A }]);
    expect(card.partnerships).toEqual([{ a: A, b: B, runs: 5, balls: 2, unbroken: false }, { a: C, b: B, runs: 2, balls: 1, unbroken: true }]);
    expect(card.yetToBat).toHaveLength(8);
    expect(scoreOf(s).thisOver.map((x) => x.label)).toEqual(['4', 'wd', 'W', '2']);
  });
  it('rounds the run rate to the ball', () => {
    expect(scoreOf(play([{ runs: 1 }, { runs: 1 }, {}, {}, {}, {}, { runs: 1 }])).runRate).toBe(2.57); // 3 off 7
  });
});

describe('innings and match', () => {
  const twentyOvers = (runs: number) => Array(120).fill({ runs });
  it('ends an innings after 20 overs and sets the target', () => {
    const s = play(twentyOvers(1));
    expect(current(s).done).toBe(true);
    expect(scoreOf(s)).toMatchObject({ runs: 120, overs: '20.0', innings: 1 });
    expect(scoreOf(ball(s))).toMatchObject({ innings: 2, target: 121, need: 121, ballsLeft: 119, first: { team: 'GOL', runs: 120 } });
  });
  it('ends an innings at ten wickets', () => {
    const s = play(Array(10).fill(caught));
    expect(current(s)).toMatchObject({ done: true, wickets: 10, legalBalls: 10 });
    expect(cardOf(current(s)).batting.filter((b) => !b.out)).toHaveLength(1);
  });
  it('ends the match the moment the target is reached', () => {
    const s = play([...twentyOvers(0), { runs: 1 }]);
    expect(s.result).toMatchObject({ winner: 'KON', text: 'Konkan Tides won by 10 wickets with 119 balls left' });
  });
  it('knows a defended total and a tie', () => {
    expect(play([{ runs: 2 }, ...Array(119).fill({}), ...Array(120).fill({})]).result).toMatchObject({ winner: 'GOL', text: 'Golconda Comets won by 2 runs' });
    expect(play(Array(240).fill({})).result).toMatchObject({ winner: null, text: 'Match tied' });
  });
  it('starts the next game with the other side batting and never resets seq', () => {
    const over = play(Array(240).fill({}));
    const next = ball(over);
    expect(next).toMatchObject({ game: 2, seq: 241 });
    expect(current(next).team).toBe('KON');
  });
  it('refuses a ball that does not follow', () => {
    expect(() => ball(startGame(1), { striker: C })).toThrow();
    expect(() => ball(startGame(1), { over: 3 })).toThrow();
  });
  it('does not modify the state it is given', () => {
    const s = play([{ runs: 1 }, caught]);
    const copy = structuredClone(s);
    ball(s, { runs: 4 });
    expect(s).toEqual(copy);
  });
});

describe('prediction points', () => {
  it('puts runs in the right bucket', () => {
    expect([0, 5, 6, 10, 11, 36].map(bucketOf)).toEqual(['0-5', '0-5', '6-10', '6-10', '11+', '11+']);
  });
  it('gives 10 for right, 3 for next to it, 0 for far off', () => {
    expect([pointsFor('0-5', 3), pointsFor('6-10', 3), pointsFor('11+', 3)]).toEqual([10, 3, 0]);
    expect([pointsFor('0-5', 8), pointsFor('6-10', 8), pointsFor('11+', 8)]).toEqual([3, 10, 3]);
    expect([pointsFor('0-5', 14), pointsFor('6-10', 14), pointsFor('11+', 14)]).toEqual([0, 3, 10]);
  });
});

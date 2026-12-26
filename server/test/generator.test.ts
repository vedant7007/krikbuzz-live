import { describe, expect, it } from 'vitest';
import { playGame, summarise } from '../scripts/simulate-games';
import { cardOf } from '../src/engine/reducer';
import { shotRange } from '../src/engine/geometry';
import { SQUADS, otherTeam } from '../src/engine/teams';

describe('2000 simulated games', () => {
  it('look like T20 cricket', () => {
    const r = summarise(2000);
    expect(r.firstInnings.mean).toBeGreaterThan(155);
    expect(r.firstInnings.mean).toBeLessThan(180);
    expect(r.firstInnings.p10).toBeGreaterThan(120);
    expect(r.firstInnings.p90).toBeLessThan(215);
    expect(r.runRate).toBeGreaterThan(7.7);
    expect(r.runRate).toBeLessThan(9.2);
    expect(r.wicketsPerInnings).toBeGreaterThan(5.5);
    expect(r.wicketsPerInnings).toBeLessThan(8);
    expect(r.chaseWinPct).toBeGreaterThan(43);
    expect(r.chaseWinPct).toBeLessThan(57);
    expect(r.golWinPct).toBeGreaterThan(43);
    expect(r.golWinPct).toBeLessThan(57);
  });
});

describe('every ball of 150 games', () => {
  const games = Array.from({ length: 150 }, (_, i) => playGame(i + 1, i * 101 + 3));
  const balls = games.flatMap((g) => g.balls);

  it('adds up: runs, extras and wickets match the cards', () => {
    for (const { state, balls } of games) {
      for (const inn of state.innings) {
        const mine = balls.filter((b) => b.innings === inn.innings);
        const card = cardOf(inn);
        expect(mine.reduce((n, b) => n + b.totalRuns, 0)).toBe(card.runs);
        expect(card.batting.reduce((n, b) => n + b.runs, 0) + card.extras.total).toBe(card.runs);
        expect(card.bowling.reduce((n, b) => n + b.runs, 0) + card.extras.byes + card.extras.legbyes).toBe(card.runs);
        expect(card.overs_.reduce((n, o) => n + o.runs, 0)).toBe(card.runs);
        expect(card.partnerships.reduce((n, p) => n + p.runs, 0)).toBe(card.runs);
        expect(mine.filter((b) => b.wicket)).toHaveLength(card.wickets);
        expect(card.bowling.reduce((n, b) => n + b.balls, 0)).toBe(inn.legalBalls);
        expect(card.bowling.reduce((n, b) => n + b.wickets, 0) + mine.filter((b) => b.wicketType === 'run out').length).toBe(card.wickets);
      }
    }
  });
  it('nobody bowls two overs in a row or more than four', () => {
    for (const { state, balls } of games) for (const inn of state.innings) {
      const byOver = [...new Map(balls.filter((b) => b.innings === inn.innings).map((b) => [b.over, b.bowler])).entries()].sort((a, b) => a[0] - b[0]);
      byOver.forEach(([, name], i) => expect(name).not.toBe(byOver[i - 1]?.[1]));
      for (const b of inn.bowlers) expect(b.balls).toBeLessThanOrEqual(24);
      const bowlers = SQUADS[otherTeam(inn.team)].filter((p) => p.bowl).map((p) => p.name);
      expect(byOver.every(([, n]) => bowlers.includes(n))).toBe(true);
    }
  });
  it('a no-ball or wide never takes a wicket except by run out', () => {
    expect(balls.filter((b) => !b.legal && b.wicket && b.wicketType !== 'run out')).toEqual([]);
  });
  it('geometry agrees with what happened', () => {
    for (const b of balls) {
      const off = b.leftHanded ? -b.angle : b.angle; // + is the off side for both hands after this
      expect(Math.abs(b.angle)).toBeLessThanOrEqual(180);
      const range = shotRange(b.shot);
      if (range) { expect(off).toBeGreaterThanOrEqual(range[0] - 0.1); expect(off).toBeLessThanOrEqual(range[1] + 0.1); }
      if (b.runs === 6) { expect(b.aerial).toBe(true); expect(b.distance).toBeGreaterThanOrEqual(72); expect(b.distance).toBeLessThanOrEqual(105); }
      if (b.runs === 4) expect(b.distance).toBe(70);
      if (b.runs === 1 && !b.wicket) { expect(b.distance).toBeGreaterThanOrEqual(18); expect(b.distance).toBeLessThanOrEqual(60); }
      if (b.totalRuns === 0) expect(b.distance).toBeLessThanOrEqual(68);
      if (b.wicketType === 'bowled' || b.wicketType === 'lbw') expect(b.distance).toBe(0);
      if (b.extraType === 'wide') expect(b.pitchX > 0.88 || b.pitchX < -0.4).toBe(true);
      if (b.wicketType === 'caught') expect(b.aerial).toBe(true);
      if (b.wicketType === 'stumped') expect(SQUADS[otherTeam(b.battingTeam)].find((p) => p.keeper)!.name).toBe(b.fielder);
      expect(b.speedKph).toBeGreaterThanOrEqual(78);
      expect(b.speedKph).toBeLessThanOrEqual(148);
      expect(b.pitchY).toBeGreaterThanOrEqual(0);
      if (b.wicketType && ['caught', 'stumped', 'run out'].includes(b.wicketType)) expect(b.fielder).toBeTruthy();
      if (b.wicketType === 'run out') expect(b.fielder).not.toBe(b.bowler);
    }
  });
});

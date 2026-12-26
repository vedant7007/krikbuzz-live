import type { Delivery } from '../types';
import { current, oversText, type GameState } from '../engine/reducer';
import { lengthOf, positionOf } from '../engine/geometry';
import { SQUADS, TEAMS, otherTeam } from '../engine/teams';

/** One ball in words and plain numbers. Templates and the LLM are both given exactly this and nothing else. */
export interface BallFacts {
  over: string; bowler: string; bowlerType: 'pace' | 'spin'; speedKph: number;
  batter: string; nonStriker: string;
  length: string; line: string; shot: string; wentTo: string; inTheAir: boolean;
  result: string; runsOffBat: number; extras: number; extraType: string | null;
  wicket: null | { how: string; batter: string; runs: number; balls: number; fielder: string | null };
  batterNow: { runs: number; balls: number };
  milestone: string | null;
  team: string; score: string; ballsLeft: number;
  chase: null | { target: number; need: number };
}

export const surname = (name: string) => name.split(' ').slice(1).join(' ') || name;

const LINES = (x: number) => (x > 0.85 ? 'wide outside off' : x > 0.32 ? 'well outside off' : x > 0.13 ? 'just outside off'
  : x >= -0.1 ? 'on the stumps' : x >= -0.4 ? 'on the pads' : 'down the leg side');
const LENGTHS = { yorker: 'a yorker', full: 'full', good: 'on a good length', short: 'short' };

export function describeBall(after: GameState, d: Delivery): BallFacts {
  const inn = after.innings[d.innings - 1] ?? current(after);
  const kind = SQUADS[otherTeam(d.battingTeam)].find((p) => p.name === d.bowler)?.bowl?.kind ?? 'pace';
  const batter = inn.batters.find((b) => b.name === d.striker)!;
  const gone = d.wicket ? inn.batters.find((b) => b.name === d.dismissed)! : null;
  const crossed = (mark: number) => batter.runs >= mark && batter.runs - d.runs < mark;
  const extra = d.extraType === 'noball' ? `no-ball${d.runs ? ` plus ${d.runs}` : ''}` : d.extraType === 'wide' ? (d.extras > 1 ? `wide plus ${d.extras - 1}` : 'wide')
    : d.extraType === 'bye' ? `${d.extras} bye${d.extras > 1 ? 's' : ''}` : d.extraType === 'legbye' ? `${d.extras} leg bye${d.extras > 1 ? 's' : ''}` : null;
  return {
    over: `${d.over}.${d.ball}`, bowler: d.bowler, bowlerType: kind, speedKph: Math.round(d.speedKph),
    batter: d.striker, nonStriker: d.nonStriker,
    length: LENGTHS[lengthOf(d.pitchY, kind)], line: LINES(d.pitchX), shot: d.shot,
    wentTo: positionOf(d.angle, d.distance, d.leftHanded), inTheAir: d.aerial,
    result: gone ? 'WICKET' : extra ?? (d.runs === 4 ? 'FOUR' : d.runs === 6 ? 'SIX' : d.runs ? `${d.runs} run${d.runs > 1 ? 's' : ''}` : 'no run'),
    runsOffBat: d.runs, extras: d.extras, extraType: d.extraType,
    wicket: gone && { how: d.wicketType!, batter: gone.name, runs: gone.runs, balls: gone.balls, fielder: d.fielder },
    batterNow: { runs: batter.runs, balls: batter.balls },
    milestone: crossed(100) ? 'hundred' : crossed(50) ? 'fifty' : null,
    team: TEAMS[d.battingTeam].name, score: `${inn.runs}/${inn.wickets}`, ballsLeft: 120 - inn.legalBalls,
    chase: inn.target === null ? null : { target: inn.target, need: Math.max(0, inn.target - inn.runs) },
  };
}
export { oversText };

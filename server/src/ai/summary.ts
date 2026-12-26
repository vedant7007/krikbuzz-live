import { cardOf, type GameState } from '../engine/reducer';
import { TEAMS } from '../engine/teams';
import type { InningsCard } from '../types';
import type { AiClient } from './client';
import { inventedNumbers, strangers, tidy, wordCount } from './validate';

const SYSTEM = `You write the three highlights of one innings of a T20 match between two invented teams, from the JSON facts given.
Answer with exactly three lines and nothing else. Each line is one highlight, a full sentence of 8 to 25 words.
Use only facts and numbers from the JSON, exactly as written. Do not calculate new numbers. No numbering, no bullets, no quotes, no dashes.
Pick the three things a fan would remember: a batter, a bowler, and a turning point such as a big over, a stand or the finish.`;

/** The best moments of an innings, straight from the card. */
function moments(card: InningsCard) {
  const batter = [...card.batting].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const bowler = [...card.bowling].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  const over = [...card.overs_].sort((a, b) => b.runs - a.runs)[0];
  const stand = [...card.partnerships].sort((a, b) => b.runs - a.runs)[0];
  return { batter, bowler, over, stand };
}

export function templateHighlights(card: InningsCard): string[] {
  const { batter, bowler, over, stand } = moments(card);
  const hits = [batter.fours && `${batter.fours} four${batter.fours > 1 ? 's' : ''}`, batter.sixes && `${batter.sixes} six${batter.sixes > 1 ? 'es' : ''}`].filter(Boolean).join(' and ');
  const bigStand = stand.runs >= 45 && stand.runs > over.runs * 2.5;
  return [
    `${batter.name} led the way with ${batter.runs}${batter.out ? '' : ' not out'} off ${batter.balls} balls${hits ? `, including ${hits}` : ''}.`,
    `${bowler.name} was the pick of the bowlers with ${bowler.wickets} for ${bowler.runs} in ${bowler.overs} overs.`,
    bigStand ? `${stand.a} and ${stand.b} put on ${stand.runs} together, the best stand of the innings.`
      : `Over ${over.over + 1} was the biggest of the innings and went for ${over.runs} runs.`,
  ];
}

export async function summaryOf(ai: AiClient | null, state: GameState, innings: 1 | 2): Promise<{ highlights: string[]; source: 'ai' | 'template' }> {
  const card = cardOf(state.innings[innings - 1]);
  const { batter, bowler, over, stand } = moments(card);
  const facts = JSON.stringify({
    team: TEAMS[card.team].name, total: `${card.runs}/${card.wickets}`, overs: card.overs, runRate: card.runRate, extras: card.extras.total,
    batting: card.batting.map((b) => ({ name: b.name, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes, out: b.out ?? 'not out' })),
    bowling: card.bowling.map((b) => ({ name: b.name, overs: b.overs, runs: b.runs, wickets: b.wickets })),
    topBatter: batter.name, bestBowler: bowler.name, bestStand: stand, biggestOver: { over: over.over + 1, runs: over.runs },
    ...(state.result && innings === 2 ? { target: state.innings[1].target, result: state.result.text } : {}),
  });
  const answer = await ai?.ask('summary', SYSTEM, facts, 220, 6000);
  const lines = (answer ?? '').split('\n').map((l) => tidy(l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ''))).filter(Boolean);
  const good = lines.length === 3 && lines.every((l) => wordCount(l) >= 5 && wordCount(l) <= 32 && !inventedNumbers(l, facts).length && !strangers(l).length);
  return good ? { highlights: lines, source: 'ai' } : { highlights: templateHighlights(card), source: 'template' };
}

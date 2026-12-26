/** Plays many games in memory and prints the averages: npm run sim -- 2000 */
import { mulberry32, nextDelivery } from '../src/engine/generator';
import { applyDelivery, startGame, type GameState } from '../src/engine/reducer';
import type { Delivery } from '../src/types';

export function playGame(game: number, seed: number): { state: GameState; balls: Delivery[] } {
  const rng = mulberry32(seed);
  let state = startGame(game);
  const balls: Delivery[] = [];
  while (!state.result) {
    const d: Delivery = { ...nextDelivery(state, rng), seq: state.seq + 1, matchId: 'sim', commentary: null, commentarySource: null, at: '2026-12-26T00:00:00.000Z' };
    state = applyDelivery(state, d);
    balls.push(d);
  }
  return { state, balls };
}

export function summarise(games: number) {
  const firsts: number[] = [];
  let wickets = 0, runs = 0, legal = 0, chases = 0, ties = 0, gol = 0, firstWkts = 0, balls = 0, sixes = 0, fours = 0;
  for (let i = 1; i <= games; i++) {
    const { state, balls: b } = playGame(i, i * 7919);
    const [one, two] = state.innings;
    firsts.push(one.runs);
    firstWkts += one.wickets;
    wickets += one.wickets + two.wickets;
    runs += one.runs + two.runs;
    legal += one.legalBalls + two.legalBalls;
    balls += b.length;
    sixes += b.filter((x) => x.runs === 6).length;
    fours += b.filter((x) => x.runs === 4).length;
    if (!state.result!.winner) ties++;
    else if (state.result!.winner === two.team) chases++;
    if (state.result!.winner === 'GOL') gol++;
  }
  firsts.sort((a, b) => a - b);
  const pct = (p: number) => firsts[Math.floor(p * (games - 1))];
  return {
    games, firstInnings: { mean: firsts.reduce((a, b) => a + b, 0) / games, p5: pct(0.05), p10: pct(0.1), p50: pct(0.5), p90: pct(0.9), p95: pct(0.95), min: firsts[0], max: firsts[games - 1] },
    runRate: (runs * 6) / legal, wicketsPerInnings: wickets / games / 2, firstInningsWickets: firstWkts / games,
    chaseWinPct: (chases * 100) / games, golWinPct: (gol * 100) / games, tiePct: (ties * 100) / games,
    ballsPerGame: balls / games, foursPerGame: fours / games, sixesPerGame: sixes / games,
  };
}

if (require.main === module) console.log(JSON.stringify(summarise(Number(process.argv[2]) || 2000), null, 1));

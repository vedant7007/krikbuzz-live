import type { MatchModel } from '../model';
import { cardOf, current, oversText, winProbability } from '../engine/reducer';
import { TEAMS, VENUE, otherTeam } from '../engine/teams';
import type { InningsCard } from '../types';
import { describeBall } from './describe';

/**
 * Everything the match knows, small enough for one prompt. An answer may only use what is in
 * here. Overs are numbered from 1, the way people say them.
 */
export function factsOf(model: MatchModel) {
  const { state, balls } = model;
  const inn = current(state);
  const score = model.score();
  const chance = winProbability(inn);
  const card = (c: InningsCard) => ({
    innings: c.innings, team: TEAMS[c.team].name, score: `${c.runs}/${c.wickets}`, runs: c.runs, wickets: c.wickets, overs: c.overs, runRate: c.runRate,
    extras: c.extras,
    fours: c.batting.reduce((n, b) => n + b.fours, 0), sixes: c.batting.reduce((n, b) => n + b.sixes, 0),
    batting: c.batting.map((b) => ({ name: b.name, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes, strikeRate: b.strikeRate, status: b.out ?? 'not out' })),
    yetToBat: c.yetToBat,
    bowling: c.bowling.map((b) => ({ name: b.name, overs: b.overs, maidens: b.maidens, runs: b.runs, wickets: b.wickets, economy: b.economy })),
    fallOfWickets: c.fallOfWickets, partnerships: c.partnerships,
    overByOver: c.overs_.map((o) => ({ over: o.over + 1, runs: o.runs, wickets: o.wickets })),
  });
  return {
    match: { teams: [TEAMS.GOL.name, TEAMS.KON.name], venue: VENUE, format: 'T20', gameNumber: state.game, finished: !!state.result, result: state.result?.text ?? null },
    now: {
      batting: TEAMS[inn.team].name, bowling: TEAMS[otherTeam(inn.team)].name, innings: inn.innings, score: `${inn.runs}/${inn.wickets}`, overs: oversText(inn.legalBalls),
      runRate: score.runRate, target: score.target, need: score.need, ballsLeft: score.ballsLeft, requiredRate: score.requiredRate,
      onStrike: score.striker.name, otherEnd: score.nonStriker.name, bowler: score.bowler.name, partnership: score.partnership,
      winChancePercent: { [TEAMS[inn.team].name]: chance, [TEAMS[otherTeam(inn.team)].name]: 100 - chance },
    },
    innings: state.innings.map((i) => card(cardOf(i))),
    lastBalls: balls.filter((b) => b.d.game === state.game).slice(-8).map(({ d }) => {
      const k = describeBall(state, d);
      return { over: k.over, bowler: k.bowler, batter: k.batter, result: k.result, shot: k.shot, how: k.wicket?.how, dismissed: k.wicket?.batter };
    }),
    previousResult: model.games.find((g) => g.game !== state.game) ?? null,
    predictionLeaders: model.book.leaderboard().slice(0, 5).map((l) => ({ rank: l.rank, name: l.name, points: l.points })),
  };
}
export type Facts = ReturnType<typeof factsOf>;

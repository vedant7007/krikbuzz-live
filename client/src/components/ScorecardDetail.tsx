'use client';

import { Ball } from '@/hooks/useMatchWebSocket';

interface Props {
  balls: Ball[];
  team1: string;
  team2: string;
}

interface BatsmanStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  isOut: boolean;
  dismissal: string | null;
  strikeRate: string;
}

interface BowlerStats {
  name: string;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: string;
}

function computeStats(inningsBalls: Ball[]) {
  const batsmen: Record<string, BatsmanStats> = {};
  const bowlers: Record<string, BowlerStats & { legalBalls: number; overRuns: Record<number, number>; overDots: Record<number, number> }> = {};
  let wickets = 0;
  const fallOfWickets: { wicket: number; runs: number; over: string; batsman: string }[] = [];
  let totalRuns = 0;

  for (const b of inningsBalls) {
    totalRuns += b.runs + b.extras;

    // Batsman stats
    if (!batsmen[b.batsman]) {
      batsmen[b.batsman] = { name: b.batsman, runs: 0, balls: 0, fours: 0, sixes: 0, isOut: false, dismissal: null, strikeRate: '0.00' };
    }
    const bat = batsmen[b.batsman];
    bat.runs += b.runs;
    if (b.is_legal) bat.balls++;
    if (b.runs === 4) bat.fours++;
    if (b.runs === 6) bat.sixes++;
    if (b.is_wicket) {
      bat.isOut = true;
      bat.dismissal = b.wicket_type;
      wickets++;
      fallOfWickets.push({
        wicket: wickets,
        runs: totalRuns,
        over: `${b.over_number}.${b.ball_number}`,
        batsman: b.batsman,
      });
    }
    bat.strikeRate = bat.balls > 0 ? ((bat.runs / bat.balls) * 100).toFixed(1) : '0.0';

    // Bowler stats
    if (!bowlers[b.bowler]) {
      bowlers[b.bowler] = { name: b.bowler, overs: '0', maidens: 0, runs: 0, wickets: 0, economy: '0.00', legalBalls: 0, overRuns: {}, overDots: {} };
    }
    const bowl = bowlers[b.bowler];
    bowl.runs += b.runs + b.extras;
    if (b.is_legal) bowl.legalBalls++;
    if (b.is_wicket) bowl.wickets++;
    bowl.overs = `${Math.floor(bowl.legalBalls / 6)}.${bowl.legalBalls % 6}`;
    bowl.economy = bowl.legalBalls > 0 ? ((bowl.runs / bowl.legalBalls) * 6).toFixed(2) : '0.00';

    // Track maiden overs
    if (!bowl.overRuns[b.over_number]) { bowl.overRuns[b.over_number] = 0; bowl.overDots[b.over_number] = 0; }
    bowl.overRuns[b.over_number] += b.runs + b.extras;
    if (b.runs === 0 && !b.extra_type && b.is_legal) bowl.overDots[b.over_number]++;
  }

  // Count maidens
  for (const bowler of Object.values(bowlers)) {
    for (const over of Object.keys(bowler.overRuns)) {
      const overNum = parseInt(over);
      const overBalls = inningsBalls.filter(b => b.over_number === overNum && b.bowler === bowler.name && b.is_legal);
      if (overBalls.length >= 6 && bowler.overRuns[overNum] === 0) {
        bowler.maidens++;
      }
    }
  }

  return {
    batsmen: Object.values(batsmen).sort((a, b) => {
      if (a.isOut && !b.isOut) return 1;
      if (!a.isOut && b.isOut) return -1;
      return b.runs - a.runs;
    }),
    bowlers: Object.values(bowlers).sort((a, b) => b.wickets - a.wickets || a.runs - b.runs),
    fallOfWickets,
  };
}

export default function ScorecardDetail({ balls, team1, team2 }: Props) {
  const innings1Balls = balls.filter(b => b.innings === 1);
  const innings2Balls = balls.filter(b => b.innings === 2);

  const renderInnings = (inningsBalls: Ball[], inningsNum: number, teamName: string) => {
    if (inningsBalls.length === 0) return null;
    const stats = computeStats(inningsBalls);
    const totalRuns = inningsBalls.reduce((s, b) => s + b.runs + b.extras, 0);
    const totalWickets = inningsBalls.filter(b => b.is_wicket).length;
    const legalBalls = inningsBalls.filter(b => b.is_legal).length;
    const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;

    return (
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm overflow-hidden">
        <div className="px-4 py-3 bg-blue-50 dark:bg-blue-900/30 flex justify-between items-center">
          <span className="font-semibold text-sm text-blue-900 dark:text-blue-100">{teamName} Innings</span>
          <span className="font-bold text-blue-700 dark:text-blue-300">{totalRuns}/{totalWickets} ({overs})</span>
        </div>

        {/* Batting */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-gray-100 dark:border-gray-700 text-gray-500">
                <th className="text-left px-3 py-2 font-medium">Batter</th>
                <th className="text-right px-2 py-2 font-medium">R</th>
                <th className="text-right px-2 py-2 font-medium">B</th>
                <th className="text-right px-2 py-2 font-medium">4s</th>
                <th className="text-right px-2 py-2 font-medium">6s</th>
                <th className="text-right px-3 py-2 font-medium">SR</th>
              </tr>
            </thead>
            <tbody>
              {stats.batsmen.map(bat => (
                <tr key={bat.name} className="border-b border-gray-50 dark:border-gray-700/50">
                  <td className="px-3 py-2">
                    <span className={`font-medium ${bat.isOut ? 'text-gray-500' : 'text-gray-900 dark:text-gray-100'}`}>
                      {bat.name} {!bat.isOut ? '*' : ''}
                    </span>
                    {bat.isOut && (
                      <span className="block text-[10px] text-gray-400">{bat.dismissal}</span>
                    )}
                  </td>
                  <td className="text-right px-2 py-2 font-semibold text-gray-900 dark:text-gray-100">{bat.runs}</td>
                  <td className="text-right px-2 py-2 text-gray-500">{bat.balls}</td>
                  <td className="text-right px-2 py-2 text-gray-500">{bat.fours}</td>
                  <td className="text-right px-2 py-2 text-gray-500">{bat.sixes}</td>
                  <td className="text-right px-3 py-2 text-gray-500">{bat.strikeRate}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Bowling */}
        <div className="border-t border-gray-200 dark:border-gray-700 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-gray-100 dark:border-gray-700 text-gray-500">
                <th className="text-left px-3 py-2 font-medium">Bowler</th>
                <th className="text-right px-2 py-2 font-medium">O</th>
                <th className="text-right px-2 py-2 font-medium">M</th>
                <th className="text-right px-2 py-2 font-medium">R</th>
                <th className="text-right px-2 py-2 font-medium">W</th>
                <th className="text-right px-3 py-2 font-medium">Econ</th>
              </tr>
            </thead>
            <tbody>
              {stats.bowlers.map(bowl => (
                <tr key={bowl.name} className="border-b border-gray-50 dark:border-gray-700/50">
                  <td className="px-3 py-2 font-medium text-gray-900 dark:text-gray-100">{bowl.name}</td>
                  <td className="text-right px-2 py-2 text-gray-500">{bowl.overs}</td>
                  <td className="text-right px-2 py-2 text-gray-500">{bowl.maidens}</td>
                  <td className="text-right px-2 py-2 text-gray-500">{bowl.runs}</td>
                  <td className="text-right px-2 py-2 font-semibold text-gray-900 dark:text-gray-100">{bowl.wickets}</td>
                  <td className="text-right px-3 py-2 text-gray-500">{bowl.economy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Fall of wickets */}
        {stats.fallOfWickets.length > 0 && (
          <div className="border-t border-gray-200 dark:border-gray-700 px-3 py-2">
            <span className="text-[10px] font-semibold text-gray-500 uppercase">Fall of Wickets: </span>
            <span className="text-[10px] text-gray-500">
              {stats.fallOfWickets.map(fow => `${fow.runs}/${fow.wicket} (${fow.batsman}, ${fow.over})`).join(' | ')}
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {renderInnings(innings1Balls, 1, team1)}
      {renderInnings(innings2Balls, 2, team2)}
      {innings1Balls.length === 0 && innings2Balls.length === 0 && (
        <div className="bg-white dark:bg-gray-800 rounded-xl p-6 text-center text-gray-400 text-sm">
          Scorecard will appear once the match starts
        </div>
      )}
    </div>
  );
}

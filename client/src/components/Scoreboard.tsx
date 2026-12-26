'use client';

import { Scorecard } from '@/hooks/useMatchWebSocket';

interface Props {
  scorecard: Scorecard | null;
  team1: string;
  team2: string;
  matchStatus: string;
}

export default function Scoreboard({ scorecard, team1, team2, matchStatus }: Props) {
  if (!scorecard) {
    return (
      <div className="bg-gradient-to-r from-blue-900 to-blue-700 rounded-2xl p-6 text-white animate-pulse">
        <div className="h-8 bg-blue-600 rounded w-48 mb-4" />
        <div className="h-12 bg-blue-600 rounded w-32" />
      </div>
    );
  }

  const battingTeam = scorecard.innings === 1 ? team1 : team2;
  const bowlingTeam = scorecard.innings === 1 ? team2 : team1;

  return (
    <div className="bg-gradient-to-r from-blue-900 via-blue-800 to-indigo-900 rounded-2xl p-5 text-white shadow-xl relative overflow-hidden">
      {/* Live indicator */}
      <div className="absolute top-3 right-3 flex items-center gap-1.5">
        <span className="relative flex h-2.5 w-2.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500" />
        </span>
        <span className="text-xs font-semibold text-red-300 uppercase tracking-wide">Live</span>
      </div>

      {/* Match info */}
      <div className="text-xs text-blue-300 font-medium mb-1 uppercase tracking-wider">
        {battingTeam} vs {bowlingTeam} &bull; {matchStatus === 'live' ? 'In Progress' : matchStatus}
      </div>

      {/* Main score */}
      <div className="flex items-baseline gap-2 mb-1">
        <span className="text-4xl font-bold tracking-tight">{scorecard.runs}/{scorecard.wickets}</span>
        <span className="text-lg text-blue-200">({scorecard.overs} ov)</span>
      </div>

      {/* Run rate and target */}
      <div className="flex gap-4 text-sm text-blue-200 mb-3">
        <span>CRR: <strong className="text-white">{scorecard.runRate}</strong></span>
        {scorecard.target && (
          <>
            <span>Target: <strong className="text-white">{scorecard.target}</strong></span>
            <span>Need: <strong className="text-yellow-300">{scorecard.remaining}</strong></span>
            {scorecard.requiredRunRate && (
              <span>RRR: <strong className="text-yellow-300">{scorecard.requiredRunRate}</strong></span>
            )}
          </>
        )}
      </div>

      {/* Current players */}
      <div className="grid grid-cols-2 gap-3 pt-3 border-t border-blue-700/50">
        <div>
          <div className="text-xs text-blue-300 uppercase tracking-wider mb-0.5">Batting</div>
          <div className="text-sm font-semibold">{scorecard.batsman} *</div>
          <div className="text-xs text-blue-300">{scorecard.nonStriker}</div>
        </div>
        <div>
          <div className="text-xs text-blue-300 uppercase tracking-wider mb-0.5">Bowling</div>
          <div className="text-sm font-semibold">{scorecard.bowler}</div>
        </div>
      </div>
    </div>
  );
}

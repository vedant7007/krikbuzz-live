'use client';

import { Scorecard } from '@/hooks/useMatchWebSocket';

interface Props {
  scorecard: Scorecard | null;
  team1: string;
  team2: string;
  matchStatus: string;
  connected: boolean;
}

export default function Scoreboard({ scorecard, team1, team2, matchStatus, connected }: Props) {
  if (!scorecard) {
    return (
      <div className="relative rounded-2xl overflow-hidden" style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e3a5f 50%, #0f172a 100%)' }}>
        <div className="p-5">
          <div className="h-4 bg-white/10 rounded w-32 mb-4 shimmer" />
          <div className="h-10 bg-white/10 rounded w-24 mb-3 shimmer" />
          <div className="h-3 bg-white/10 rounded w-48 shimmer" />
        </div>
      </div>
    );
  }

  const battingTeam = scorecard.innings === 1 ? team1 : team2;
  const bowlingTeam = scorecard.innings === 1 ? team2 : team1;
  const isChasing = scorecard.innings === 2;

  return (
    <div className="relative rounded-2xl overflow-hidden" style={{ background: 'linear-gradient(135deg, #0c1929 0%, #162d50 40%, #1a3a5c 60%, #0f2340 100%)' }}>
      {/* Subtle pattern overlay */}
      <div className="absolute inset-0 opacity-[0.03]" style={{ backgroundImage: 'radial-gradient(circle at 25% 25%, white 1px, transparent 1px)', backgroundSize: '24px 24px' }} />

      <div className="relative p-5">
        {/* Top bar: match info + live badge */}
        <div className="flex items-center justify-between mb-3">
          <div className="text-[11px] text-cyan-300/70 font-medium uppercase tracking-[0.15em]">
            {battingTeam} vs {bowlingTeam}
          </div>
          <div className="flex items-center gap-2">
            {connected && matchStatus === 'live' && (
              <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-500/20 border border-red-500/30">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-red-500" />
                </span>
                <span className="text-[10px] font-bold text-red-400 uppercase tracking-wider">Live</span>
              </div>
            )}
            {!connected && (
              <span className="text-[10px] font-medium text-yellow-500/80 uppercase tracking-wider">Connecting...</span>
            )}
          </div>
        </div>

        {/* Score */}
        <div className="flex items-end gap-3 mb-1">
          <span className="text-[42px] font-black tracking-tight text-white leading-none" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {scorecard.runs}<span className="text-white/40">/</span>{scorecard.wickets}
          </span>
          <span className="text-base text-cyan-300/60 font-medium mb-1.5">
            ({scorecard.overs})
          </span>
        </div>

        {/* Stats row */}
        <div className="flex items-center gap-4 text-[12px] mb-4">
          <div className="text-slate-400">
            CRR <span className="text-white font-semibold">{scorecard.runRate}</span>
          </div>
          {isChasing && scorecard.target && (
            <>
              <div className="text-slate-400">
                Target <span className="text-white font-semibold">{scorecard.target}</span>
              </div>
              <div className="text-slate-400">
                Need <span className="text-cyan-400 font-semibold">{scorecard.remaining}</span>
              </div>
              {scorecard.requiredRunRate && (
                <div className="text-slate-400">
                  RRR <span className="text-cyan-400 font-semibold">{scorecard.requiredRunRate}</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Current players */}
        <div className="flex gap-6 pt-3 border-t border-white/[0.06]">
          <div className="flex-1">
            <div className="text-[10px] text-cyan-400/50 uppercase tracking-[0.15em] mb-1 font-medium">Batting</div>
            <div className="text-[13px] font-semibold text-white/90">{scorecard.batsman} *</div>
            <div className="text-[11px] text-slate-500">{scorecard.nonStriker}</div>
          </div>
          <div className="flex-1">
            <div className="text-[10px] text-cyan-400/50 uppercase tracking-[0.15em] mb-1 font-medium">Bowling</div>
            <div className="text-[13px] font-semibold text-white/90">{scorecard.bowler}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

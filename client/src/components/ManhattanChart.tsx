'use client';

import { Ball } from '@/hooks/useMatchWebSocket';

interface Props {
  balls: Ball[];
  currentInnings: number;
}

export default function ManhattanChart({ balls, currentInnings }: Props) {
  const inningsBalls = balls.filter(b => b.innings === currentInnings);
  const overRuns: number[] = [];

  for (let o = 0; o < 20; o++) {
    const overBalls = inningsBalls.filter(b => b.over_number === o);
    if (overBalls.length > 0) {
      overRuns.push(overBalls.reduce((sum, b) => sum + b.runs + b.extras, 0));
    }
  }

  if (overRuns.length === 0) {
    return (
      <div className="rounded-xl p-4" style={{ background: '#111827', border: '1px solid rgba(148, 163, 184, 0.08)' }}>
        <h3 className="text-[10px] font-semibold text-slate-500 uppercase tracking-[0.15em] mb-2">
          Runs Per Over
        </h3>
        <div className="text-[13px] text-slate-600 text-center py-6">Waiting for data...</div>
      </div>
    );
  }

  const maxRuns = Math.max(...overRuns, 1);
  const chartHeight = 100;

  return (
    <div className="rounded-xl p-4" style={{ background: '#111827', border: '1px solid rgba(148, 163, 184, 0.08)' }}>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-[10px] font-semibold text-slate-500 uppercase tracking-[0.15em]">
          Runs Per Over
        </h3>
        <span className="text-[10px] text-slate-600">Innings {currentInnings}</span>
      </div>

      <div className="flex items-end gap-[3px]" style={{ height: chartHeight }}>
        {overRuns.map((runs, idx) => {
          const height = (runs / maxRuns) * chartHeight;
          const isLast = idx === overRuns.length - 1;

          let barColor = 'bg-cyan-500/60';
          if (runs >= 15) barColor = 'bg-purple-500';
          else if (runs >= 10) barColor = 'bg-emerald-500';
          else if (runs <= 3) barColor = 'bg-slate-700';

          return (
            <div key={idx} className="flex-1 flex flex-col items-center justify-end">
              <span className="text-[8px] text-slate-500 mb-0.5 font-medium" style={{ fontVariantNumeric: 'tabular-nums' }}>{runs}</span>
              <div
                className={`w-full rounded-t ${barColor} ${isLast ? 'animate-pulse-glow' : ''} transition-all duration-500`}
                style={{ height: Math.max(height, 3), minWidth: 6 }}
              />
              <span className="text-[7px] text-slate-600 mt-1 font-medium">{idx + 1}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

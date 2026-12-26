'use client';

import { Ball } from '@/hooks/useMatchWebSocket';

interface Props {
  balls: Ball[];
  currentInnings: number;
}

export default function ManhattanChart({ balls, currentInnings }: Props) {
  const inningsBalls = balls.filter(b => b.innings === currentInnings);

  // Group by over
  const overRuns: number[] = [];
  const maxOvers = 20;

  for (let o = 0; o < maxOvers; o++) {
    const overBalls = inningsBalls.filter(b => b.over_number === o);
    const runs = overBalls.reduce((sum, b) => sum + b.runs + b.extras, 0);
    if (overBalls.length > 0) {
      overRuns.push(runs);
    }
  }

  if (overRuns.length === 0) {
    return (
      <div className="bg-white dark:bg-gray-800 rounded-xl p-4 shadow-sm">
        <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">
          Runs Per Over
        </h3>
        <div className="text-sm text-gray-400 text-center py-4">Waiting for data...</div>
      </div>
    );
  }

  const maxRuns = Math.max(...overRuns, 1);
  const chartHeight = 120;

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl p-4 shadow-sm">
      <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-3">
        Runs Per Over (Innings {currentInnings})
      </h3>

      <div className="flex items-end gap-1" style={{ height: chartHeight }}>
        {overRuns.map((runs, idx) => {
          const height = (runs / maxRuns) * chartHeight;
          const isLastOver = idx === overRuns.length - 1;

          let barColor = 'bg-blue-400 dark:bg-blue-500';
          if (runs >= 15) barColor = 'bg-purple-500';
          else if (runs >= 10) barColor = 'bg-green-500';
          else if (runs <= 3) barColor = 'bg-gray-300 dark:bg-gray-600';

          return (
            <div key={idx} className="flex-1 flex flex-col items-center justify-end">
              <span className="text-[9px] text-gray-500 mb-0.5 font-medium">{runs}</span>
              <div
                className={`w-full rounded-t-sm ${barColor} ${isLastOver ? 'animate-pulse' : ''} transition-all duration-300`}
                style={{ height: Math.max(height, 2) }}
              />
              <span className="text-[8px] text-gray-400 mt-1">{idx + 1}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

'use client';

import { Ball } from '@/hooks/useMatchWebSocket';

interface Partnership {
  batsman1: string;
  batsman2: string;
  runs: number;
  balls: number;
  active: boolean;
}

interface Props {
  balls: Ball[];
  currentInnings: number;
}

export default function PartnershipTracker({ balls, currentInnings }: Props) {
  const inningsBalls = balls.filter(b => b.innings === currentInnings);

  if (inningsBalls.length === 0) {
    return null;
  }

  // Compute partnerships
  const partnerships: Partnership[] = [];
  let currentBat1 = '';
  let currentBat2 = '';
  let partnershipRuns = 0;
  let partnershipBalls = 0;

  for (const ball of inningsBalls) {
    const bat1 = ball.batsman;
    const bat2 = ball.non_striker;

    // Check if this is a new partnership
    const pair = [bat1, bat2].sort().join('|');
    const currentPair = [currentBat1, currentBat2].sort().join('|');

    if (pair !== currentPair && currentBat1) {
      partnerships.push({
        batsman1: currentBat1,
        batsman2: currentBat2,
        runs: partnershipRuns,
        balls: partnershipBalls,
        active: false,
      });
      partnershipRuns = 0;
      partnershipBalls = 0;
    }

    currentBat1 = bat1;
    currentBat2 = bat2;
    partnershipRuns += ball.runs + ball.extras;
    if (ball.is_legal) partnershipBalls++;
  }

  // Add current partnership
  if (currentBat1) {
    partnerships.push({
      batsman1: currentBat1,
      batsman2: currentBat2,
      runs: partnershipRuns,
      balls: partnershipBalls,
      active: true,
    });
  }

  const maxPartnershipRuns = Math.max(...partnerships.map(p => p.runs), 1);

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl p-4 shadow-sm">
      <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-3">
        Partnerships
      </h3>

      <div className="space-y-2">
        {partnerships.map((p, idx) => (
          <div key={idx} className={`${p.active ? 'bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800' : ''} rounded-lg p-2`}>
            <div className="flex justify-between items-center mb-1">
              <span className="text-xs text-gray-600 dark:text-gray-400">
                {p.batsman1.split(' ').pop()} & {p.batsman2.split(' ').pop()}
                {p.active && <span className="ml-1 text-green-600 text-[10px] font-semibold">ACTIVE</span>}
              </span>
              <span className="text-xs font-bold text-gray-900 dark:text-gray-100">
                {p.runs} ({p.balls}b)
              </span>
            </div>
            <div className="w-full bg-gray-100 dark:bg-gray-700 rounded-full h-1.5">
              <div
                className={`h-1.5 rounded-full transition-all duration-500 ${p.active ? 'bg-green-500' : 'bg-blue-400'}`}
                style={{ width: `${(p.runs / maxPartnershipRuns) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

'use client';

import { Ball } from '@/hooks/useMatchWebSocket';

interface Props {
  balls: Ball[];
  commentaries: Map<number, string>;
}

function getBallColor(ball: Ball): string {
  if (ball.is_wicket) return 'bg-red-500 text-white';
  if (ball.runs === 6) return 'bg-purple-500 text-white';
  if (ball.runs === 4) return 'bg-green-500 text-white';
  if (ball.runs === 0 && !ball.extra_type) return 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-300';
  if (ball.extra_type === 'wide' || ball.extra_type === 'noball') return 'bg-yellow-400 text-yellow-900';
  return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200';
}

function getBallLabel(ball: Ball): string {
  if (ball.is_wicket) return 'W';
  if (ball.extra_type === 'wide') return 'Wd';
  if (ball.extra_type === 'noball') return 'Nb';
  return ball.runs.toString();
}

function getEventEmoji(ball: Ball): string {
  if (ball.is_wicket) return '🔴';
  if (ball.runs === 6) return '🏏';
  if (ball.runs === 4) return '💥';
  return '';
}

export default function BallFeed({ balls, commentaries }: Props) {
  const recentBalls = balls.slice(-30).reverse();

  // Group balls by over
  const currentOverBalls = balls.filter(
    b => b.over_number === (balls[balls.length - 1]?.over_number ?? 0) &&
         b.innings === (balls[balls.length - 1]?.innings ?? 1)
  );

  return (
    <div className="space-y-4">
      {/* This Over */}
      <div className="bg-white dark:bg-gray-800 rounded-xl p-4 shadow-sm">
        <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">
          This Over
        </h3>
        <div className="flex gap-2 flex-wrap">
          {currentOverBalls.length === 0 ? (
            <span className="text-sm text-gray-400">New over starting...</span>
          ) : (
            currentOverBalls.map((ball, i) => (
              <div
                key={`${ball.seq}-${i}`}
                className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold shadow-sm transition-all ${getBallColor(ball)} ${i === currentOverBalls.length - 1 ? 'ring-2 ring-offset-2 ring-blue-500 scale-110' : ''}`}
              >
                {getBallLabel(ball)}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Ball-by-ball feed */}
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm divide-y divide-gray-100 dark:divide-gray-700">
        <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider px-4 py-2">
          Ball-by-Ball
        </h3>
        {recentBalls.length === 0 ? (
          <div className="p-4 text-center text-gray-400 text-sm">
            Waiting for the first ball...
          </div>
        ) : (
          recentBalls.map((ball) => {
            const commentary = commentaries.get(ball.seq) || ball.commentary;
            return (
              <div key={ball.seq} className="px-4 py-3 flex items-start gap-3">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${getBallColor(ball)}`}>
                  {getBallLabel(ball)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-gray-900 dark:text-gray-100">
                      {getEventEmoji(ball)} {ball.over_number}.{ball.ball_number}
                    </span>
                    <span className="text-xs text-gray-500">
                      {ball.bowler} to {ball.batsman}
                    </span>
                  </div>
                  {commentary && (
                    <p className="text-sm text-gray-600 dark:text-gray-400 mt-0.5 leading-snug">
                      {commentary}
                    </p>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

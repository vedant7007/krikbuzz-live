'use client';

import { Ball } from '@/hooks/useMatchWebSocket';

interface Props {
  balls: Ball[];
  commentaries: Map<number, string>;
}

function getBallStyle(ball: Ball): string {
  if (ball.is_wicket) return 'bg-red-500 text-white shadow-red-500/30 shadow-md';
  if (ball.runs === 6) return 'bg-purple-500 text-white shadow-purple-500/30 shadow-md';
  if (ball.runs === 4) return 'bg-emerald-500 text-white shadow-emerald-500/30 shadow-md';
  if (ball.runs === 0 && !ball.extra_type) return 'bg-slate-700/80 text-slate-300';
  if (ball.extra_type === 'wide' || ball.extra_type === 'noball') return 'bg-yellow-500/80 text-yellow-100';
  return 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30';
}

function getBallLabel(ball: Ball): string {
  if (ball.is_wicket) return 'W';
  if (ball.extra_type === 'wide') return 'Wd';
  if (ball.extra_type === 'noball') return 'Nb';
  return ball.runs.toString();
}

export default function BallFeed({ balls, commentaries }: Props) {
  const recentBalls = balls.slice(-30).reverse();
  const currentOverBalls = balls.filter(
    b => b.over_number === (balls[balls.length - 1]?.over_number ?? 0) &&
         b.innings === (balls[balls.length - 1]?.innings ?? 1)
  );

  return (
    <div className="space-y-3">
      {/* This Over */}
      <div className="rounded-xl p-4" style={{ background: '#111827', border: '1px solid rgba(148, 163, 184, 0.08)' }}>
        <h3 className="text-[10px] font-semibold text-slate-500 uppercase tracking-[0.15em] mb-3">
          This Over
        </h3>
        <div className="flex gap-2.5 flex-wrap">
          {currentOverBalls.length === 0 ? (
            <span className="text-[13px] text-slate-600">New over starting...</span>
          ) : (
            currentOverBalls.map((ball, i) => (
              <div
                key={`${ball.seq}-${i}`}
                className={`w-10 h-10 rounded-full flex items-center justify-center text-[13px] font-bold transition-all ${getBallStyle(ball)} ${
                  i === currentOverBalls.length - 1 ? 'ring-2 ring-cyan-400/40 ring-offset-2 ring-offset-[#111827] scale-110' : ''
                }`}
              >
                {getBallLabel(ball)}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Ball-by-ball feed */}
      <div className="rounded-xl overflow-hidden" style={{ background: '#111827', border: '1px solid rgba(148, 163, 184, 0.08)' }}>
        <h3 className="text-[10px] font-semibold text-slate-500 uppercase tracking-[0.15em] px-4 py-3" style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.06)' }}>
          Ball-by-Ball
        </h3>
        {recentBalls.length === 0 ? (
          <div className="p-6 text-center text-slate-600 text-[13px]">
            Waiting for the first ball...
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: 'rgba(148, 163, 184, 0.04)' }}>
            {recentBalls.slice(0, 15).map((ball) => {
              const commentary = commentaries.get(ball.seq) || ball.commentary;
              return (
                <div key={ball.seq} className="px-4 py-3 flex items-start gap-3 animate-fade-in">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold flex-shrink-0 ${getBallStyle(ball)}`}>
                    {getBallLabel(ball)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-semibold text-white/90">
                        {ball.over_number}.{ball.ball_number}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {ball.bowler} to {ball.batsman}
                      </span>
                    </div>
                    {commentary && (
                      <p className="text-[12px] text-slate-400 mt-0.5 leading-relaxed">
                        {commentary}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

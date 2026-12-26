'use client';

import { useState } from 'react';
import { makePrediction } from '@/lib/api';

interface Props {
  matchId: string;
  currentInnings: number;
  currentOver: number;
  leaderboard: any[];
  userPredictions: any[];
  onPredictionMade: () => void;
}

const bucketConfig = [
  { id: '0-5', label: '0-5', emoji: '🛡️', desc: 'Defensive', color: 'from-blue-600 to-blue-700' },
  { id: '6-10', label: '6-10', emoji: '⚡', desc: 'Moderate', color: 'from-cyan-500 to-blue-500' },
  { id: '11+', label: '11+', emoji: '🔥', desc: 'Big Over', color: 'from-orange-500 to-red-500' },
];

export default function PredictionPanel({
  matchId, currentInnings, currentOver, leaderboard, userPredictions, onPredictionMade,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const nextOver = currentOver;
  const alreadyPredicted = userPredictions.some(
    p => p.innings === currentInnings && p.over_number === nextOver
  );

  const handlePredict = async (bucket: string) => {
    if (alreadyPredicted || loading) return;
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      await makePrediction(matchId, currentInnings, nextOver, bucket);
      setSuccess(`Predicted ${bucket} for over ${nextOver + 1}`);
      onPredictionMade();
    } catch (err: any) {
      setError(err.message || 'Failed to predict');
    } finally {
      setLoading(false);
    }
  };

  const medals = ['🥇', '🥈', '🥉'];

  return (
    <div className="space-y-3">
      {/* Prediction card */}
      <div className="rounded-xl p-4" style={{ background: '#111827', border: '1px solid rgba(148, 163, 184, 0.08)' }}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[10px] font-semibold text-slate-500 uppercase tracking-[0.15em]">
            Predict Over {nextOver + 1}
          </h3>
          <span className="text-[10px] text-cyan-400/60 font-medium">10 / 3 / 0 pts</span>
        </div>

        {alreadyPredicted ? (
          <div className="text-[13px] text-emerald-400 font-medium py-2 text-center rounded-lg" style={{ background: 'rgba(16, 185, 129, 0.08)' }}>
            Predicted! Waiting for result...
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2.5">
            {bucketConfig.map(b => (
              <button
                key={b.id}
                onClick={() => handlePredict(b.id)}
                disabled={loading}
                className={`py-4 rounded-xl font-bold text-white bg-gradient-to-b ${b.color} hover:brightness-110 active:scale-95 transition-all disabled:opacity-40 shadow-lg`}
              >
                <div className="text-lg mb-0.5">{b.emoji}</div>
                <div className="text-[15px]">{b.label}</div>
                <div className="text-[9px] opacity-60 font-medium mt-0.5">{b.desc}</div>
              </button>
            ))}
          </div>
        )}

        {error && <p className="text-[12px] text-red-400 mt-2 text-center">{error}</p>}
        {success && <p className="text-[12px] text-emerald-400 mt-2 text-center">{success}</p>}
      </div>

      {/* Leaderboard */}
      <div className="rounded-xl overflow-hidden" style={{ background: '#111827', border: '1px solid rgba(148, 163, 184, 0.08)' }}>
        <h3 className="text-[10px] font-semibold text-slate-500 uppercase tracking-[0.15em] px-4 py-3" style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.06)' }}>
          Leaderboard
        </h3>
        {leaderboard.length === 0 ? (
          <div className="px-4 pb-4 pt-2 text-[13px] text-slate-600 text-center">No predictions yet</div>
        ) : (
          <div>
            {leaderboard.slice(0, 10).map((entry, idx) => (
              <div
                key={entry.userId}
                className="px-4 py-2.5 flex items-center gap-3"
                style={{ borderBottom: idx < 9 ? '1px solid rgba(148, 163, 184, 0.04)' : 'none' }}
              >
                <span className="w-6 text-center text-[13px]">
                  {idx < 3 ? medals[idx] : <span className="text-slate-600 text-[12px] font-medium">{entry.rank}</span>}
                </span>
                <span className="flex-1 text-[13px] font-medium text-slate-300 truncate">
                  {entry.name}
                </span>
                <span className="text-[13px] font-bold text-cyan-400" style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {entry.score}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

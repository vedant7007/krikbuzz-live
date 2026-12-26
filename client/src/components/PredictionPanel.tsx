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

export default function PredictionPanel({
  matchId,
  currentInnings,
  currentOver,
  leaderboard,
  userPredictions,
  onPredictionMade,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const nextOver = currentOver; // Predict for the upcoming over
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
      setSuccess(`Predicted ${bucket} runs for over ${nextOver + 1}!`);
      onPredictionMade();
    } catch (err: any) {
      setError(err.message || 'Failed to submit prediction');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Prediction card */}
      <div className="bg-white dark:bg-gray-800 rounded-xl p-4 shadow-sm">
        <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-3">
          Predict Over {nextOver + 1} Runs
        </h3>

        {alreadyPredicted ? (
          <div className="text-sm text-green-600 dark:text-green-400 font-medium">
            You already predicted for this over. Wait for the result!
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {['0-5', '6-10', '11+'].map(bucket => (
              <button
                key={bucket}
                onClick={() => handlePredict(bucket)}
                disabled={loading}
                className="py-3 px-4 rounded-xl font-bold text-lg bg-gradient-to-b from-blue-500 to-blue-600 text-white hover:from-blue-600 hover:to-blue-700 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
              >
                {bucket}
              </button>
            ))}
          </div>
        )}

        {error && <p className="text-sm text-red-500 mt-2">{error}</p>}
        {success && <p className="text-sm text-green-500 mt-2">{success}</p>}

        <p className="text-xs text-gray-400 mt-2">
          10 pts for exact, 3 pts for adjacent bucket. Locks when over starts.
        </p>
      </div>

      {/* Leaderboard */}
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm overflow-hidden">
        <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider px-4 py-3">
          Prediction Leaderboard
        </h3>
        {leaderboard.length === 0 ? (
          <div className="px-4 pb-4 text-sm text-gray-400">No predictions yet</div>
        ) : (
          <div className="divide-y divide-gray-100 dark:divide-gray-700">
            {leaderboard.slice(0, 10).map((entry, idx) => (
              <div key={entry.userId} className="px-4 py-2.5 flex items-center gap-3">
                <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                  idx === 0 ? 'bg-yellow-400 text-yellow-900' :
                  idx === 1 ? 'bg-gray-300 text-gray-700' :
                  idx === 2 ? 'bg-amber-600 text-white' :
                  'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                }`}>
                  {entry.rank}
                </span>
                <span className="flex-1 text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                  {entry.name}
                </span>
                <span className="text-sm font-bold text-blue-600 dark:text-blue-400">
                  {entry.score} pts
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

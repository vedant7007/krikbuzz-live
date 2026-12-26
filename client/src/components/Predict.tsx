'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { plural } from '@/lib/derive';
import { store, useLive } from '@/lib/store';
import type { Bucket, MatchState } from '@/lib/types';

const BUCKETS: [Bucket, string][] = [['0-5', 'Quiet over'], ['6-10', 'Steady'], ['11+', 'Big over']];

/** The next over nobody has bowled a ball of yet. */
export function nextOver(state: MatchState | null): { innings: 1 | 2; over: number; ballsUntil: number } | null {
  const last = state?.deliveries[state.deliveries.length - 1];
  if (!last || !state) return null;
  const s = state.score;
  const done = s.legalBalls % 6 === 0 && s.legalBalls > 0;
  const ballsUntil = done ? 0 : 6 - (s.legalBalls % 6);
  const inningsOver = s.wickets >= 10 || s.legalBalls >= 120 || (s.need !== null && s.need <= 0);
  if (last.over < 19 && !inningsOver) return { innings: s.innings, over: last.over + 1, ballsUntil };
  return s.innings === 1 ? { innings: 2, over: 0, ballsUntil: inningsOver ? 0 : ballsUntil } : null;
}

export function Predict() {
  const state = useLive(l => l.state);
  const user = useLive(l => l.user);
  const mine = useLive(l => l.predictions);
  const [busy, setBusy] = useState<Bucket | null>(null);
  const [error, setError] = useState('');
  const next = nextOver(state);
  const made = next && mine.find(p => p.game === state?.game && p.innings === next.innings && p.over === next.over);
  const recent = mine.filter(p => p.game === state?.game && p !== made).slice(-3).reverse();

  const pick = async (bucket: Bucket) => {
    if (!next || busy) return;
    setBusy(bucket); setError('');
    try {
      const { prediction } = await api.predict({ innings: next.innings, over: next.over, bucket });
      store.addPrediction(prediction);
    } catch (e) {
      const err = e as ApiError;
      setError(err.code === 'over_started' ? 'That over has just started. Try the next one.' : err.status === 401 ? 'Your session ended. Log in again to guess.' : err.message);
      if (err.status === 401) store.setUser(null);
      if (err.status === 409) void store.refreshPredictions();
    } finally { setBusy(null); }
  };

  return (
    <section className="predict" id="predict" aria-labelledby="predict-h">
      <div className="lock" aria-hidden="true"><span style={{ width: next ? `${(next.ballsUntil / 6) * 100}%` : 0 }} /></div>
      <div className="in">
        <h2 id="predict-h">{next ? <>How many in over {next.over + 1}?</> : 'Last over of the match'}</h2>
        {next ? (
          <>
            <p className="note" style={{ marginTop: 6 }}>Guess the runs before it starts. {next.ballsUntil ? `You have ${plural(next.ballsUntil, 'ball')} left` : 'It starts with the next ball'}. Right is 10 points, one box off is 3.</p>
            <div className="buckets">
              {BUCKETS.map(([id, label]) => (
                <button key={id} className="bucket" aria-pressed={made?.bucket === id || busy === id} disabled={!user || !!made || !!busy} onClick={() => void pick(id)}>
                  <span className="r fig">{id.replace('-', ' to ')}</span><span className="l">{label}</span>
                </button>
              ))}
            </div>
            {user === null && <p className="note"><Link href="/signup">Make a free account</Link> to play, or <Link href="/login">log in</Link>.</p>}
            {made && <p className="note" role="status">You said {made.bucket.replace('-', ' to ')}. We will count it up when the over ends.</p>}
          </>
        ) : <p className="note" style={{ marginTop: 6 }}>You can guess again as soon as the next match starts.</p>}
        {error && <p className="note bad" role="alert">{error}</p>}
        {recent.length > 0 && (
          <ul className="calls" aria-label="Your recent guesses">
            {recent.map(p => (
              <li key={`${p.innings}-${p.over}`}><span>Over {p.over + 1}: you said {p.bucket.replace('-', ' to ')}{p.overRuns !== null && `, it went for ${p.overRuns}`}</span>
                <span className={`pts tnum${p.points === 10 ? ' hit' : ''}`}>{p.settled ? `+${p.points ?? 0}` : 'Waiting'}</span></li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

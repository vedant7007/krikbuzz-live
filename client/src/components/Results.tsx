'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { TEAMS } from '@/lib/derive';
import { useLive } from '@/lib/store';
import type { GameResult } from '@/lib/types';
import { Crest } from './Icon';

export function Results() {
  const [games, setGames] = useState<GameResult[] | null>(null);
  const [error, setError] = useState('');
  const latest = useLive(l => l.state?.lastResult?.game);
  useEffect(() => { api.games().then(r => { setGames(r.games); setError(''); }).catch(e => setError((e as Error).message)); }, [latest]);
  if (error) return <p className="notice" role="alert" style={{ marginTop: 28 }}>{error}</p>;
  if (!games) return <div className="skel" style={{ height: 360, marginTop: 28 }} />;
  if (!games.length) return <p className="lede">The first match is still being played. Its result will appear here.</p>;
  const wins = (t: 'GOL' | 'KON') => games.filter(g => g.winner === t).length;
  return (
    <>
      <p className="lede">{games.length === 1 ? 'After one match' : `Over the last ${games.length} matches`}: Comets {wins('GOL')}, Tides {wins('KON')}.</p>
      <ol style={{ marginTop: 28, borderTop: '2px solid var(--ink)' }}>
        {games.map(g => (
          <li className="result" key={g.game}>
            <span className="muted">Match {g.game}</span>
            {[g.first, g.second].map(s => <span key={s.team} className={`side${g.winner && g.winner !== s.team ? ' lost' : ''}`}><Crest team={s.team} size={32} /><b>{TEAMS[s.team].short}</b><span className="fig">{s.score.split(' ')[0]} <small>{s.score.split(' ')[1]}</small></span></span>)}
            <span><b>{g.text}</b>{(g.topScorer || g.topBowler) && <span className="muted" style={{ display: 'block', fontSize: '.9375rem' }}>{[g.topScorer, g.topBowler].filter(Boolean).join(', ')}</span>}</span>
          </li>
        ))}
      </ol>
    </>
  );
}

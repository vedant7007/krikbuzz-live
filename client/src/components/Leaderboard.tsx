'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useLive } from '@/lib/store';
import type { LeaderRow } from '@/lib/types';
import { Predict } from './Predict';

export function Leaderboard() {
  const [scope, setScope] = useState<'all' | 'game'>('all');
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [error, setError] = useState('');
  const pushed = useLive(l => l.state?.leaderboard); // a new list arrives after every over, which is our cue to refresh
  const user = useLive(l => l.user);
  useEffect(() => {
    let off = false;
    api.leaderboard(scope).then(r => { if (!off) { setRows(r.leaderboard); setError(''); } }).catch(e => { if (!off) setError((e as Error).message); });
    return () => { off = true; };
  }, [scope, pushed]);
  const top = rows?.slice(0, 3) ?? [];
  const order = [top[1], top[0], top[2]];
  return (
    <div className="body" style={{ paddingBottom: 0 }}>
      <section aria-labelledby="lb">
        <div className="sec-head"><h2 id="lb">Who is guessing best</h2>
          <div className="seg" role="group" aria-label="Leaderboard period"><button aria-pressed={scope === 'all'} onClick={() => setScope('all')}>All matches</button><button aria-pressed={scope === 'game'} onClick={() => setScope('game')}>This match</button></div></div>
        {error && <p className="notice" role="alert">{error}</p>}
        {!rows && !error && <div className="skel" style={{ height: 280 }} />}
        {rows?.length === 0 && <p className="lede">Nobody has scored {scope === 'game' ? 'in this match' : ''} yet. Guess the next over and the top spot is yours.</p>}
        {top.length === 3 && <div className="podium" style={{ marginTop: 8 }}>{order.map(r => <div key={r.userId} className={`p${r.rank}`}><span className="pos">{r.rank === 1 ? 'First' : r.rank === 2 ? 'Second' : 'Third'}</span><span className="name">{r.name}</span><span className="pt fig">{r.points}</span></div>)}</div>}
        {!!rows?.length && <div className="scroll" style={{ marginTop: 20 }}><table className="tbl"><thead><tr><th scope="col">Fan</th><th scope="col">Points</th><th scope="col">Guesses</th><th scope="col">Exactly right</th></tr></thead>
          <tbody>{rows.map(r => <tr key={r.userId} className={r.userId === user?.id ? 'me' : ''}><td><span className="tnum muted" style={{ display: 'inline-block', width: 34 }}>{r.rank}</span><span className="nm">{r.name}{r.userId === user?.id && ' (you)'}</span></td><td className="k">{r.points}</td><td>{r.predictions}</td><td>{r.exact}</td></tr>)}</tbody></table></div>}
      </section>
      <aside className="rail"><Predict /></aside>
    </div>
  );
}

'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { plural } from '@/lib/derive';
import { store, useLive } from '@/lib/store';
import type { EngineStatus } from '@/lib/types';

const AWAY = 12;

/** Really closes this browser's socket for twelve seconds, then shows the missed balls coming back in order. */
export function Lab() {
  const seq = useLive(l => l.state?.seq ?? 0);
  const deliveries = useLive(l => l.state?.deliveries);
  const [phase, setPhase] = useState<'idle' | 'away' | 'back'>('idle');
  const [left, setLeft] = useState(AWAY);
  const [cut, setCut] = useState(0);         // last ball we had when the line was cut
  const [returned, setReturned] = useState(0); // last ball replayed on return
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  useEffect(() => () => { clearInterval(timer.current); if (store.get().link === 'offline') store.restoreConnection(); }, []);

  const drop = () => {
    const from = store.lastSeq();
    setCut(from); setReturned(0); setPhase('away'); setLeft(AWAY);
    store.dropConnection();
    let n = AWAY;
    timer.current = setInterval(() => {
      setLeft(--n);
      if (n > 0) return;
      clearInterval(timer.current);
      setPhase('back');
      // The store turns "live" once the server has sent everything we missed.
      const stop = store.subscribe(() => { if (store.get().link === 'live') { stop(); setReturned(store.lastSeq()); } });
      store.restoreConnection();
    }, 1000);
  };
  const first = phase === 'idle' ? Math.max(1, seq - 11) : cut - 5;
  const has = new Set(deliveries?.map(d => d.seq));
  const missed = returned ? returned - cut : 0;
  return (
    <section className="lab on-dark" aria-labelledby="lab-h">
      <h2 id="lab-h">Cut your own connection</h2>
      <p>Each box is a ball this browser has received, by its number. Press the button and this page really drops off the match for {AWAY} seconds. Balls keep being bowled. When you return, watch the gap fill.</p>
      <div className="tape">{Array.from({ length: 12 }, (_, i) => {
        const n = first + i;
        const caught = phase === 'back' && returned > 0 && n > cut && n <= returned;
        const got = has.has(n) || (n > 0 && n <= cut) || (phase === 'idle' && n <= seq);
        return <span key={i} className={`fig ${caught ? 'caught' : got ? 'got' : 'missed'}`} style={caught ? { animationDelay: `${(n - cut) * 90}ms` } : undefined}>{n}</span>;
      })}</div>
      <div style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap' }}>
        <button className="btn" onClick={drop} disabled={phase === 'away' || !seq}>{phase === 'away' ? `Back in ${left}` : phase === 'back' ? 'Cut it again' : 'Cut my connection'}</button>
        <span role="status">{phase === 'away' ? `Offline. Last ball received: ${cut}.` : missed ? `Asked for everything after ball ${cut}. Got ${plural(missed, 'missed ball')} back, in order, then went live.` : ''}</span>
      </div>
    </section>
  );
}

export function EngineFacts() {
  const [s, setS] = useState<EngineStatus | null>(null);
  useEffect(() => {
    let off = false;
    const load = () => { if (!document.hidden) api.status().then(x => { if (!off) setS(x); }).catch(() => {}); };
    load();
    const t = setInterval(load, 5000);
    return () => { off = true; clearInterval(t); };
  }, []);
  const up = s ? (s.uptimeSec > 86400 ? `${Math.floor(s.uptimeSec / 86400)}d ${Math.floor((s.uptimeSec % 86400) / 3600)}h` : s.uptimeSec > 3600 ? `${Math.floor(s.uptimeSec / 3600)}h ${Math.floor((s.uptimeSec % 3600) / 60)}m` : `${Math.floor(s.uptimeSec / 60)}m`) : '';
  const items: [string, string][] = s ? [
    ['Fans connected now', String(s.connections)], ['Time to reach every fan', `${Math.max(1, Math.round(s.fanoutMs.p95))} ms`], ['Balls bowled so far', s.seq.toLocaleString('en-IN')],
    ['Lines written by AI', `${Math.round(s.ai.aiCommentaryPct)}%`], ['Up for', up],
  ] : [];
  return <dl className="facts">{s ? items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="fig">{v}</dd></div>) : Array.from({ length: 5 }, (_, i) => <div key={i}><div className="skel" style={{ height: 58 }} /></div>)}</dl>;
}

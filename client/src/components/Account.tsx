'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { currentSubscription, pushSupported, turnOffAlerts, turnOnAlerts } from '@/lib/push';
import { store, useLive } from '@/lib/store';
import { toast } from '@/lib/toast';

export function Account() {
  const user = useLive(l => l.user);
  const mine = useLive(l => l.predictions);
  const board = useLive(l => l.state?.leaderboard);
  const router = useRouter();
  if (user === undefined) return <div className="skel" style={{ height: 320 }} />;
  if (!user) return <><h1>You are not logged in</h1><p className="lede">Log in to see your points, your guesses and your wicket alerts.</p><p style={{ marginTop: 24, display: 'flex', gap: 10 }}><Link className="btn" href="/login">Log in</Link><Link className="btn line" href="/signup">Create account</Link></p></>;
  const me = board?.find(r => r.userId === user.id);
  const logout = async () => { try { await api.logout(); } finally { store.setUser(null); toast('You are logged out'); router.push('/'); } };
  const everywhere = async () => {
    try { await api.logoutEverywhere(); store.setUser(null); toast('Logged out on every device'); router.push('/'); } catch (e) { toast((e as Error).message); }
  };
  return (
    <>
      <h1>{user.name}</h1>
      <p className="lede">{user.email}{user.role === 'admin' && ', match admin'}</p>
      <dl className="facts">
        <div><dt>Points</dt><dd className="fig">{me?.points ?? 0}</dd></div><div><dt>Rank</dt><dd className="fig">{me?.rank ?? 'None yet'}</dd></div>
        <div><dt>Guesses</dt><dd className="fig">{me?.predictions ?? mine.length}</dd></div><div><dt>Spot on</dt><dd className="fig">{me?.exact ?? 0}</dd></div>
      </dl>
      <div className="two">
        <section><h2>Your recent guesses</h2>
          {mine.length ? <div className="scroll"><table className="tbl"><thead><tr><th scope="col">Over</th><th scope="col">You said</th><th scope="col">It went for</th><th scope="col">Points</th></tr></thead>
            <tbody>{[...mine].reverse().slice(0, 20).map(p => <tr key={`${p.game}-${p.innings}-${p.over}`}><td>Match {p.game}, innings {p.innings}, over {p.over + 1}</td><td>{p.bucket.replace('-', ' to ')}</td><td>{p.overRuns ?? 'Waiting'}</td><td className="k">{p.points ?? ''}</td></tr>)}</tbody></table></div>
            : <p className="lede">No guesses in this match yet. <Link href="/match#predict">Guess the next over</Link>.</p>}
        </section>
        <div className="stack" style={{ gap: 20 }}><Alerts />{user.role === 'admin' && <Admin />}<div className="tile"><h3>Leave</h3><p className="muted">Used a shared computer? Log out everywhere and every other device is signed out too.</p><div className="row"><button className="btn line" onClick={() => void logout()}>Log out</button><button className="btn line" onClick={() => void everywhere()}>Log out everywhere</button></div></div></div>
      </div>
    </>
  );
}

function Alerts() {
  const [on, setOn] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { currentSubscription().then(s => setOn(!!s), () => setOn(false)); }, []);
  const run = async (f: () => Promise<unknown>, next: boolean, done: string) => { setError(''); try { await f(); setOn(next); toast(done); } catch (e) { setError((e as Error).message); } };
  return (
    <div className="tile"><h3>Wicket alerts</h3>
      <p className="muted">A notification when a wicket falls, even with this site closed. They stop three hours after your last visit.</p>
      {!pushSupported() ? <p className="hint">This browser cannot receive alerts. On an iPhone, add the site to your Home Screen first.</p> : (
        <div className="row">
          <button className="btn" disabled={on === null} onClick={() => void run(on ? turnOffAlerts : turnOnAlerts, !on, on ? 'Wicket alerts are off' : 'Wicket alerts are on')}>{on ? 'Turn alerts off' : 'Turn alerts on'}</button>
          {on && <button className="btn line" onClick={() => void run(async () => api.pushTest((await currentSubscription())!.endpoint), true, 'Test alert sent')}>Send a test</button>}
        </div>)}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

function Admin() {
  const [error, setError] = useState('');
  const bowl = async (o?: string) => { setError(''); try { await api.simulate(o); toast(o ? `Next ball: ${o}` : 'Ball bowled'); } catch (e) { setError((e as Error).message); } };
  return (
    <div className="tile"><h3>Match control</h3><p className="muted">Bowl the next ball now. Only admins can do this, and the server checks.</p>
      <div className="row"><button className="btn small" onClick={() => void bowl()}>Bowl a ball</button>{['wicket', 'six', 'four', 'dot'].map(o => <button key={o} className="btn line small" onClick={() => void bowl(o)}>{o[0].toUpperCase() + o.slice(1)}</button>)}</div>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

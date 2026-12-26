'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import { TEAMS } from '@/lib/derive';
import { store, useLive } from '@/lib/store';
import { toast } from '@/lib/toast';
import { Roll } from './bits';

type Errors = Partial<Record<'name' | 'email' | 'password' | 'form', string>>;

export function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const signup = mode === 'signup';
  const router = useRouter();
  const user = useLive(l => l.user);
  const [v, setV] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState<Errors>({});
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (user && !busy) router.replace('/account'); }, [user, busy, router]);

  const check = (): Errors => {
    const e: Errors = {};
    if (signup && v.name.trim().length < 2) e.name = 'Enter the name other fans will see, at least 2 letters.';
    if (!/^\S+@\S+\.\S+$/.test(v.email.trim())) e.email = 'Enter a full email address, like asha@example.com.';
    if (!v.password) e.password = 'Enter your password.';
    else if (signup && v.password.length < 8) e.password = 'Use at least 8 characters.';
    return e;
  };
  const finish = async (run: () => Promise<{ user: { name: string } & Parameters<typeof store.setUser>[0] }>, hello: string) => {
    setBusy(true); setErrors({});
    try {
      const r = await run();
      store.setUser(r.user);
      toast(`${hello}, ${r.user!.name}`);
      router.push('/');
    } catch (err) {
      const x = err as ApiError;
      setErrors(x.status === 409 ? { email: 'That email already has an account. Log in instead.' } : { form: x.status === 401 ? 'That email and password do not match an account.' : x.message });
      setBusy(false);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const found = check();
    setErrors(found);
    const first = (['name', 'email', 'password'] as const).find(k => found[k]);
    if (first) { form.current?.querySelector<HTMLInputElement>(`[name=${first}]`)?.focus(); return; }
    const body = { email: v.email.trim(), password: v.password };
    void finish(() => (signup ? api.signup({ ...body, name: v.name.trim() }) : api.login(body)), signup ? 'Welcome' : 'Welcome back');
  };
  const input = (name: 'name' | 'email' | 'password', label: string, extra: React.InputHTMLAttributes<HTMLInputElement>, hint?: string) => {
    const el = <input className="input" id={name} name={name} value={v[name]} onChange={e => { setV({ ...v, [name]: e.target.value }); if (errors[name]) setErrors({ ...errors, [name]: undefined }); }} aria-invalid={!!errors[name]} aria-describedby={errors[name] ? `${name}-e` : hint ? `${name}-h` : undefined} {...extra} />;
    return (
      <div className="field"><label htmlFor={name}>{label}</label>
        {name === 'password' ? <div className="pw">{el}<button type="button" onClick={() => setShow(!show)} aria-pressed={show}>{show ? 'Hide' : 'Show'}</button></div> : el}
        {errors[name] ? <p className="error" id={`${name}-e`} role="alert">{errors[name]}</p> : hint && <p className="hint" id={`${name}-h`}>{hint}</p>}
      </div>
    );
  };
  return (
    <div className="auth">
      <div className="form"><div>
        <h1>{signup ? 'Create your account' : 'Log in'}</h1>
        <p className="lede" style={{ marginTop: 10, fontSize: '1.0625rem' }}>{signup ? 'Call overs, join the chat and ask the match anything.' : 'Your points and calls are where you left them.'}</p>
        <form ref={form} onSubmit={submit} noValidate>
          {errors.form && <p className="notice" role="alert">{errors.form}</p>}
          {signup && input('name', 'Name', { autoComplete: 'nickname', maxLength: 40 }, 'Shown in chat and on the leaderboard.')}
          {input('email', 'Email', { type: 'email', autoComplete: 'email', inputMode: 'email' })}
          {input('password', 'Password', { type: show ? 'text' : 'password', autoComplete: signup ? 'new-password' : 'current-password', maxLength: 72 }, signup ? 'At least 8 characters.' : undefined)}
          <button className="btn wide" style={{ minHeight: 50 }} disabled={busy}>{busy ? 'One moment' : signup ? 'Create account' : 'Log in'}</button>
        </form>
        {!signup && <><p className="or">Just looking?</p><button className="btn line wide" disabled={busy} onClick={() => void finish(() => api.login({ email: 'fan@krikbuzz.test', password: 'fan-demo-2026' }), 'Welcome')}>Use the demo account</button></>}
        <p style={{ marginTop: 24 }}>{signup ? 'Already have an account? ' : 'New here? '}<Link href={signup ? '/login' : '/signup'}><b>{signup ? 'Log in' : 'Create an account'}</b></Link></p>
      </div></div>
      <Aside />
    </div>
  );
}

/** The match keeps going while you sign in. */
function Aside() {
  const s = useLive(l => l.state?.score);
  const line = useLive(l => l.state?.deliveries.findLast(d => d.commentary)?.commentary);
  return (
    <aside className="aside on-dark" aria-label="Live score">
      <div className="stripes" />
      <p className="xtra" style={{ fontSize: '1.125rem' }}>{s ? `${TEAMS[s.battingTeam].name} are batting` : 'Finding the score'}</p>
      <div>
        <div className="big fig">{s ? <><Roll value={s.runs} />/<Roll value={s.wickets} /></> : '0/0'}</div>
        <p style={{ marginTop: 18, fontSize: '1.25rem' }}>{s ? `${s.overs} overs${s.need !== null && s.need > 0 ? `, need ${s.need} from ${s.ballsLeft} balls` : `, ${s.runRate.toFixed(2)} an over`}` : ''}</p>
      </div>
      <p className="xtra" style={{ minHeight: '3.2em', fontSize: '1.125rem', maxWidth: '46ch', color: 'var(--on-pine-2)' }}>{line}</p>
    </aside>
  );
}

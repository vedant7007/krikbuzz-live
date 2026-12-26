'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import { store, useLive } from '@/lib/store';
import { canListen, listen, speak } from '@/lib/voice';
import { Icon } from './Icon';

type Tab = 'chat' | 'ask';
interface Turn { q: string; a?: string; source?: 'data' | 'ai' | 'refusal'; error?: string }

/** Fan chat and "Ask the match", side by side in one box. */
export function Talk() {
  const [tab, setTab] = useState<Tab>('chat');
  const [turns, setTurns] = useState<Turn[]>([]);
    useEffect(() => {
    const go = () => { if (location.hash === '#ask') setTab('ask'); if (location.hash === '#talk') setTab('chat'); };
    go();
    addEventListener('hashchange', go);
    return () => removeEventListener('hashchange', go);
  }, []);
  const arrows = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const to: Tab = tab === 'chat' ? 'ask' : 'chat';
    setTab(to); document.getElementById(`tab-${to}`)?.focus();
  };
  const tabProps = (id: Tab) => ({ role: 'tab', id: `tab-${id}`, 'aria-controls': `panel-${id}`, 'aria-selected': tab === id, tabIndex: tab === id ? 0 : -1, onClick: () => setTab(id), onKeyDown: arrows } as const);
  return (
    <section className="talk" id="talk" aria-label="Chat and questions">
      <span id="ask" />
      <div className="tabs" role="tablist"><button {...tabProps('chat')}>Fan chat</button><button {...tabProps('ask')}>Ask the match</button></div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>{tab === 'chat' ? <Chat /> : <Ask turns={turns} setTurns={setTurns} />}</div>
    </section>
  );
}

const Gate = ({ what }: { what: string }) => <p className="hint" style={{ padding: '8px 4px' }}><Link href="/login"><b>Log in</b></Link> or <Link href="/signup"><b>create an account</b></Link> to {what}.</p>;

function Chat() {
  const chat = useLive(l => l.state?.chat);
  const user = useLive(l => l.user);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useEffect(() => { if (stick.current && log.current) log.current.scrollTop = log.current.scrollHeight; }, [chat]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || sending) return;
    setSending(true); setError('');
    try {
      const { message } = await api.chat(t);
      stick.current = true;
      store.addChat(message);
      setText('');
    } catch (err) {
      const x = err as ApiError;
      setError(x.status === 429 ? `Slow down a little. You can send again in ${x.retryAfter ?? 10} seconds.` : x.status === 422 ? 'That message was not sent because it breaks the chat rules. Keep it about the cricket.' : x.message);
    } finally { setSending(false); }
  };
  return (
    <>
      <div className="log" ref={log} tabIndex={0} aria-label="Messages" onScroll={e => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}>
        {!chat?.length && <p className="empty">Nobody has said anything yet. Who is winning this?</p>}
        {chat?.map(m => (
          <div className="msg" key={m.id}>
            <span className="avatar" aria-hidden="true">{m.name[0]?.toUpperCase()}</span>
            <div><b>{m.name}</b><time dateTime={m.at}>{new Date(m.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</time><div>{m.text}</div></div>
          </div>
        ))}
      </div>
      <div className="compose">
        {error && <p className="error" role="alert">{error}</p>}
        {user ? (
          <form onSubmit={send}>
            <label className="sr" htmlFor="chat-in">Message</label>
            <input id="chat-in" className="input" value={text} onChange={e => setText(e.target.value)} maxLength={280} placeholder="Say something about that ball" autoComplete="off" />
            <button className="btn" disabled={!text.trim() || sending} aria-label="Send message"><Icon name="send" /></button>
          </form>
        ) : <Gate what="join the chat" />}
      </div>
    </>
  );
}

const noop = () => () => {};
const IDEAS = ['Who is the top scorer?', 'What happened in the last over?', 'Who has the best bowling figures?', 'Can they still win this?'];

function Ask({ turns, setTurns }: { turns: Turn[]; setTurns: (f: (t: Turn[]) => Turn[]) => void }) {
  const user = useLive(l => l.user);
  const [text, setText] = useState('');
  const [hearing, setHearing] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const voice = useSyncExternalStore(noop, canListen, () => false); // the server cannot know, so assume not
  const stop = useRef<() => void>(undefined);
  const log = useRef<HTMLDivElement>(null);
  const busy = turns.length > 0 && !turns[turns.length - 1].a && !turns[turns.length - 1].error;
  useEffect(() => () => stop.current?.(), []);
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [turns]);

  const ask = async (q: string, aloud = false) => {
    q = q.trim();
    if (!q || busy) return;
    setText(''); setVoiceError('');
    setTurns(t => [...t, { q }]);
    const finish = (patch: Partial<Turn>) => setTurns(t => t.map((x, i) => (i === t.length - 1 ? { ...x, ...patch } : x)));
    try {
      const r = await api.ask(q);
      finish({ a: r.answer, source: r.source });
      if (aloud) speak(r.answer);
    } catch (e) { finish({ error: (e as ApiError).message }); }
  };
  const mic = () => {
    if (hearing) { stop.current?.(); return; }
    setVoiceError(''); setHearing(true);
    stop.current = listen({ text: (t, final) => { setText(t); if (final) void ask(t, true); }, end: () => setHearing(false), error: m => { setVoiceError(m); setHearing(false); } });
  };
  return (
    <>
      <div className="log" ref={log} aria-live="polite">
        {!turns.length && (
          <div className="empty" style={{ maxWidth: '36ch' }}>
            <p>Every answer comes from the balls bowled in this match. If the data cannot answer, it will say so.</p>
            {user && <div className="ideas">{IDEAS.map(q => <button key={q} className="idea" onClick={() => void ask(q)}>{q}</button>)}</div>}
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} style={{ display: 'contents' }}>
            <p className="q">{t.q}</p>
            {t.a ? <div className="a">{t.a}<small>{t.source === 'data' ? 'Read straight from the scorecard' : t.source === 'ai' ? 'Written by AI, numbers checked against the scorecard' : 'Not in the match data'}</small></div>
              : t.error ? <p className="error" role="alert">{t.error}</p>
              : <div className="a"><span className="writing" role="img" aria-label="Looking it up"><i /><i /><i /></span></div>}
          </div>
        ))}
      </div>
      <div className="compose">
        {voiceError && <p className="error" role="alert">{voiceError}</p>}
        {user ? (
          <form onSubmit={e => { e.preventDefault(); void ask(text); }}>
            <label className="sr" htmlFor="ask-in">Question</label>
            <input id="ask-in" className="input" value={text} onChange={e => setText(e.target.value)} maxLength={300} placeholder={hearing ? 'Listening' : 'Ask about this match'} autoComplete="off" />
            {voice && <button type="button" className="icon-btn" aria-pressed={hearing} aria-label={hearing ? 'Stop listening' : 'Ask by voice'} onClick={mic}><Icon name="mic" /></button>}
            <button className="btn" disabled={!text.trim() || busy} aria-label="Ask"><Icon name="send" /></button>
          </form>
        ) : <Gate what="ask a question" />}
      </div>
    </>
  );
}
